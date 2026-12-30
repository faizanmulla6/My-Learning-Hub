-- My Learning Hub.app. The installer fills in the path and compiles this on the Mac it runs on.
property hub : "@HUB@"

on run
	openHub()
end run

-- Clicking the Dock icon while the app is open.
on reopen
	openHub()
end reopen

on quit
	try
		do shell script quoted form of hub & " stop"
	end try
	continue quit
end quit

on openHub()
	try
		do shell script quoted form of hub & " open"
	on error reason
		activate
		display alert "My Learning Hub could not start" message reason as critical
		quit
	end try
end openHub
