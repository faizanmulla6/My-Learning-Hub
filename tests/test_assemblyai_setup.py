"""The AssemblyAI tool, played by small stand-in programs. Nothing is installed or contacted."""

import os
import tempfile
import time
import unittest
from unittest import mock

import support
from support import write_program

import ai_service
import app as app_mod
import assemblyai_cli as cli
from providers.base import ProviderError

HOST = {"Host": "localhost"}


@unittest.skipIf(os.name == "nt", "stand-in programs are shell scripts")
class ToolTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.bin = folder.name
        for target in (mock.patch.dict(os.environ, {"PATH": f"{self.bin}:/usr/bin:/bin"}),
                       mock.patch.object(cli, "_extra_dirs", return_value=[]), mock.patch.object(cli, "_job", None)):
            target.start()
            self.addCleanup(target.stop)
        self.web = app_mod.app.test_client()

    def tool(self, whoami="", version="0.1.8", name="assembly", extra=""):
        write_program(self.bin, name, f'''
case "$1" in
  --version) echo "{version}";;
  whoami) {whoami or "exit 4"};;
  {extra}
esac
''')

    def state(self):
        return cli.detect()["state"]

    def wait(self):
        for _ in range(100):
            job = cli.current_job()
            if job["status"] != "running":
                return job
            time.sleep(0.05)
        self.fail("job did not finish")

    def test_states(self):
        self.assertEqual(self.state(), "not_installed")
        cases = {
            "ready": dict(whoami="echo '{\"reachable\": true, \"api_key\": \"abc...xyz\"}'"),
            "signed_out": dict(whoami="exit 4"),
            "key_rejected": dict(whoami="echo '{\"reachable\": false}'; exit 4"),
            "offline": dict(whoami="echo '{\"reachable\": null}'; exit 1"),
            "broken": dict(whoami="echo oops >&2; exit 1"),
            "incompatible": dict(version="0.1.2"),
        }
        for expected, options in cases.items():
            self.tool(**options)
            with self.subTest(expected):
                self.assertEqual(self.state(), expected)
        self.tool(version="GNU assembler 2.4")
        self.assertEqual(self.state(), "broken")

    def test_found_outside_the_path(self):
        self.tool(whoami="echo '{\"reachable\": true}'")
        with mock.patch.dict(os.environ, {"PATH": "/usr/bin:/bin"}), \
                mock.patch.object(cli, "_extra_dirs", return_value=[self.bin]):
            found = cli.detect()
        self.assertEqual((found["state"], found["on_path"]), ("ready", False))

    def test_community_tool_is_not_mistaken_for_the_official_one(self):
        self.tool(name="aai")
        found = cli.detect()
        self.assertEqual(found["state"], "not_installed")
        self.assertEqual([o["command"] for o in found["others"]], ["aai"])

    def test_pipx_is_blocked_when_it_holds_the_community_tool(self):
        real = os.path.join(self.bin, "venvs", "aai-cli", "bin")
        os.makedirs(real)
        os.symlink(write_program(real, "aai", ""), os.path.join(self.bin, "aai"))
        write_program(self.bin, "pipx", "")
        pipx = next(m for m in cli.public_methods() if m["id"] == "pipx")
        self.assertFalse(pipx["available"])
        self.assertTrue(pipx["blocked"])

    def test_missing_package_managers(self):
        with mock.patch.dict(os.environ, {"PATH": self.bin}):
            self.assertFalse(any(m["available"] for m in cli.public_methods()))
            self.assertEqual(self.post("install", {"method": "uv", "agreed": True}).json["code"], "unavailable")

    def post(self, path, body):
        return self.web.post(f"/api/setup/assemblyai/{path}", json=body, headers=HOST)

    def test_install_needs_agreement_and_a_known_method(self):
        write_program(self.bin, "uv", "touch \"$(dirname \"$0\")/ran\"")
        self.assertEqual(self.post("install", {"method": "uv"}).json["code"], "not_agreed")
        self.assertEqual(self.post("install", {"method": "uv; rm -rf /", "agreed": True}).status_code, 400)
        self.assertFalse(os.path.exists(os.path.join(self.bin, "ran")))

    def test_install_success_runs_only_the_shown_command(self):
        write_program(self.bin, "uv", "echo \"args: $*\"; echo \"key: $OPENAI_API_KEY\"")
        write_program(self.bin, "git", "")
        with mock.patch.dict(os.environ, {"OPENAI_API_KEY": "leak-me"}):
            self.post("install", {"method": "uv", "agreed": True})
            job = self.wait()
        self.assertEqual(job["status"], "done")
        self.assertEqual(f"uv {job['log'][0][6:]}", next(m for m in cli.public_methods() if m["id"] == "uv")["commands"][0])
        self.assertEqual(job["log"][1], "key:")

    def test_install_failures_are_explained(self):
        write_program(self.bin, "git", "")
        cases = {"network": "fatal: Could not resolve host: github.com", "permission": "Permission denied (os error 13)",
                 "disk_full": "No space left on device", "failed": "something odd"}
        for code, line in cases.items():
            write_program(self.bin, "uv", f"echo '{line}'; exit 1")
            self.post("install", {"method": "uv", "agreed": True})
            with self.subTest(code):
                self.assertEqual(self.wait()["error"]["code"], code)

    def test_cancel_stops_the_whole_process(self):
        write_program(self.bin, "git", "")
        write_program(self.bin, "uv", "sleep 30 & echo started; wait")
        self.post("install", {"method": "uv", "agreed": True})
        self.assertEqual(self.post("install", {"method": "uv", "agreed": True}).json["code"], "busy")
        time.sleep(0.2)
        self.web.delete("/api/setup/assemblyai/job", headers=HOST)
        self.assertEqual(self.wait()["status"], "cancelled")
        cli._job.process.wait(timeout=5)

    def read(self, name):
        with open(os.path.join(self.bin, name), encoding="utf-8") as handle:
            return handle.read()

    def test_key_goes_in_on_stdin(self):
        self.tool(extra='login) echo "$*" > "$(dirname "$0")/args"; cat > "$(dirname "$0")/key";;')
        cli.login_with_key("a" * 32)
        self.assertEqual(self.read("key"), "a" * 32)
        self.assertNotIn("a" * 32, self.read("args"))
        self.tool(extra="login) echo rejected >&2; exit 4;;")
        with self.assertRaises(ProviderError) as caught:
            cli.login_with_key("b" * 32)
        self.assertEqual(caught.exception.code, "invalid_credentials")

    def test_transcribes_through_the_tool(self):
        result = ('{"language_code":"en","words":[{"text":"Actions","start":0,"end":500},'
                  '{"text":"matter.","start":500,"end":900},{"text":"Always","start":1000,"end":1500}]}')
        self.tool(extra=f"transcribe) echo '{result}';;")
        data = cli.transcribe_audio(b"audio", None, language="en")
        lang, segments, _ = ai_service.read_assemblyai_result(data, [], False)
        self.assertEqual((lang, [s["text"] for s in segments]), ("en", ["Actions matter.", "Always"]))
        with self.assertRaises(ProviderError):
            cli.transcribe_audio(b"audio", None, language="--config x")

    def test_check_skips_what_was_skipped(self):
        self.web.put("/api/settings", json={"setup_progress": {"assemblyai_tool": "skipped", "nonsense": "done"}}, headers=HOST)
        reply = self.web.get("/api/setup/status", headers=HOST).json
        self.assertEqual(reply["progress"], {"assemblyai_tool": "skipped"})
        item = next(c for c in reply["checks"] if c["id"] == "assemblyai")
        self.assertEqual((item["state"], item["runs"]), ("skipped", "cloud"))


if __name__ == "__main__":
    unittest.main()
