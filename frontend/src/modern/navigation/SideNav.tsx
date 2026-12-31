import { GROUPS } from './destinations'
import { NavItem } from './NavItem'
import { type Route, routeHash } from './route'

interface Props {
  route: Route
  subjects: string[]
  iconOnly: boolean
}

export function SideNav({ route, subjects, iconOnly }: Props) {
  return (
    <div className="nav-scroll">
      {GROUPS.map((group) => (
        <div key={group.name} role="group" aria-label={group.name} className="nav-group">
          {!iconOnly && <p className="nav-heading">{group.name}</p>}
          {group.items.map((item) => (
            <div key={item.id}>
              <NavItem
                item={item}
                iconOnly={iconOnly}
                current={item.id === route.view || (item.id === 'courses' && route.view === 'studio')}
              />
              {item.id === 'courses' && route.view === 'courses' && !iconOnly && subjects.length > 0 && (
                <div className="nav-sub" role="group" aria-label="Subjects">
                  {['', ...subjects].map((name) => (
                    <a
                      key={name}
                      href={routeHash('courses', name)}
                      className="nav-item nav-item-small"
                      aria-current={route.detail === name ? 'true' : undefined}
                    >
                      <span className="truncate">{name || 'All subjects'}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
