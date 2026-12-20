import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { isApiMode } from '../../config/appConfig'
import DataModeBadge from '../common/DataModeBadge'
import './AppShell.css'

function AppShell({
  activeBookingCount = 0,
  unreadNotificationCount = 0,
  parkedVehicleCount = 0,
  defaultLocationId = 1,
  children
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [openDropdown, setOpenDropdown] = useState(null)
  const routerLocation = useLocation()

  useEffect(() => {
    setMenuOpen(false)
    setOpenDropdown(null)
  }, [routerLocation.pathname])

  const smartParkingTarget = defaultLocationId
    ? `/smart-parking/${defaultLocationId}`
    : '/smart-parking'

  const myParkingActive =
    routerLocation.pathname.startsWith('/reservations') ||
    routerLocation.pathname.startsWith('/reserve') ||
    routerLocation.pathname.startsWith('/parkback')

  const intelligenceActive =
    routerLocation.pathname.startsWith('/traffic') ||
    routerLocation.pathname.startsWith('/festcast') ||
    routerLocation.pathname.startsWith('/queuesense') ||
    routerLocation.pathname.startsWith('/safe-exit')

  const exploreActive =
    routerLocation.pathname.startsWith('/explore') ||
    routerLocation.pathname.startsWith('/find') ||
    routerLocation.pathname.startsWith('/smart-parking')

  const mobileSections = [
    {
      heading: 'HOME',
      links: [{ to: '/', label: 'Dashboard', end: true }]
    },
    {
      heading: 'EXPLORE',
      links: [
        { to: '/explore', label: 'Explore Parking & CrowdFlow' },
        { to: smartParkingTarget, label: 'Visual Bay & Camera View' }
      ]
    },
    {
      heading: 'MY PARKING',
      links: [
        {
          to: '/reservations',
          label: 'Bookings, QR Pass & Waitlist',
          badge: activeBookingCount,
          tone: 'primary'
        },
        {
          to: '/parkback',
          label: 'ParkBack (Find My Car)',
          badge: parkedVehicleCount,
          tone: 'primary'
        },
        {
          to: '/notifications',
          label: 'Alerts & Notifications',
          badge: unreadNotificationCount,
          tone: 'danger'
        }
      ]
    },
    {
      heading: 'SMART INTELLIGENCE',
      links: [
        { to: '/traffic', label: 'Traffic & Route Advisor' },
        { to: '/festcast', label: 'FestCast Demand Forecast' },
        { to: '/queuesense', label: 'QueueSense Entry Monitor' },
        { to: '/safe-exit', label: 'SafeWalk & SafeExit' },
        { to: '/emergency', label: 'Emergency Assistance' }
      ]
    },
    {
      heading: 'ADMIN',
      links: [{ to: '/admin', label: 'Admin Operations Panel' }]
    }
  ]

  return (
    <div className="ps-shell">
      <div className="ps-top-status-bar" role="status">
        <DataModeBadge compact />
        <span>
          {isApiMode()
            ? 'API mode active (VITE_API_BASE_URL). No silent fallback to demo data.'
            : 'Local Demo Mode: Availability, congestion, queue estimates, map pins, and vehicle movement are simulated.'}
        </span>
      </div>

      <header className="ps-navbar">
        <div className="ps-navbar-inner">
          <NavLink to="/" className="ps-brand" aria-label="ParkSmart Fest Home">
            <span className="ps-brand-icon" aria-hidden="true">
              🅿️
            </span>
            <span className="ps-brand-text">
              ParkSmart <strong>Fest</strong>
            </span>
          </NavLink>

          <nav className="ps-nav-desktop" aria-label="Main navigation">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `ps-nav-link ${isActive ? 'is-active' : ''}`
              }
            >
              Dashboard
            </NavLink>

            <NavLink
              to="/explore"
              className={`ps-nav-link ${exploreActive && !routerLocation.pathname.startsWith('/smart-parking') ? 'is-active' : ''}`}
            >
              Explore
            </NavLink>

            <NavLink
              to={smartParkingTarget}
              className={`ps-nav-link ${routerLocation.pathname.startsWith('/smart-parking') ? 'is-active' : ''}`}
            >
              Live Bay View
            </NavLink>

            {/* MY PARKING grouped dropdown */}
            <div
              className="ps-dropdown"
              onMouseLeave={() => setOpenDropdown(null)}
            >
              <button
                type="button"
                className={`ps-nav-link ps-dropdown-trigger ${myParkingActive ? 'is-active' : ''}`}
                aria-expanded={openDropdown === 'myparking'}
                onClick={() =>
                  setOpenDropdown((prev) =>
                    prev === 'myparking' ? null : 'myparking'
                  )
                }
              >
                <span>My Parking</span>
                {(activeBookingCount > 0 || parkedVehicleCount > 0) && (
                  <span className="ps-nav-badge tone-primary">
                    {activeBookingCount + parkedVehicleCount}
                  </span>
                )}
                <span className="ps-caret" aria-hidden="true">
                  ▾
                </span>
              </button>

              {openDropdown === 'myparking' && (
                <div className="ps-dropdown-menu" role="menu">
                  <NavLink to="/reservations" role="menuitem">
                    Reservations, QR &amp; Waitlist
                  </NavLink>
                  <NavLink to="/parkback" role="menuitem">
                    ParkBack (Find My Car)
                  </NavLink>
                </div>
              )}
            </div>

            {/* SMART INTELLIGENCE grouped dropdown */}
            <div
              className="ps-dropdown"
              onMouseLeave={() => setOpenDropdown(null)}
            >
              <button
                type="button"
                className={`ps-nav-link ps-dropdown-trigger ${intelligenceActive ? 'is-active' : ''}`}
                aria-expanded={openDropdown === 'intel'}
                onClick={() =>
                  setOpenDropdown((prev) => (prev === 'intel' ? null : 'intel'))
                }
              >
                <span>Intelligence</span>
                <span className="ps-caret" aria-hidden="true">
                  ▾
                </span>
              </button>

              {openDropdown === 'intel' && (
                <div className="ps-dropdown-menu" role="menu">
                  <NavLink to="/traffic" role="menuitem">
                    Traffic &amp; Route Advisor
                  </NavLink>
                  <NavLink to="/festcast" role="menuitem">
                    FestCast Demand Forecast
                  </NavLink>
                  <NavLink to="/queuesense" role="menuitem">
                    QueueSense Entry Queues
                  </NavLink>
                  <NavLink to="/safe-exit" role="menuitem">
                    SafeWalk &amp; SafeExit
                  </NavLink>
                </div>
              )}
            </div>

            <NavLink
              to="/notifications"
              className={({ isActive }) =>
                `ps-nav-link ${isActive ? 'is-active' : ''}`
              }
            >
              <span>Alerts</span>
              {unreadNotificationCount > 0 && (
                <span className="ps-nav-badge tone-danger">
                  {unreadNotificationCount}
                </span>
              )}
            </NavLink>

            <NavLink
              to="/emergency"
              className={({ isActive }) =>
                `ps-nav-link ${isActive ? 'is-active' : ''}`
              }
            >
              Emergency
            </NavLink>
          </nav>

          <div className="ps-navbar-right">
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `ps-admin-link ${isActive ? 'is-active' : ''}`
              }
            >
              Admin Panel
            </NavLink>

            <button
              type="button"
              className="ps-menu-toggle"
              aria-expanded={menuOpen}
              aria-controls="ps-mobile-drawer"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              {menuOpen ? '✕ Close' : '☰ Menu'}
              {(unreadNotificationCount > 0 || activeBookingCount > 0) &&
                !menuOpen && <span className="ps-menu-dot" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav
            id="ps-mobile-drawer"
            className="ps-mobile-drawer"
            aria-label="Mobile navigation"
          >
            {mobileSections.map((section) => (
              <div key={section.heading} className="ps-drawer-group">
                <span className="ps-drawer-heading">{section.heading}</span>
                {section.links.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `ps-drawer-link ${isActive ? 'is-active' : ''}`
                    }
                  >
                    <span>{item.label}</span>
                    {item.badge > 0 && (
                      <span className={`ps-nav-badge tone-${item.tone}`}>
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
        )}
      </header>

      <div className="ps-shell-main">{children}</div>

      <footer className="ps-footer" id="about">
        <div className="ps-footer-inner">
          <div>
            <h3>🅿️ ParkSmart Fest</h3>
            <p>Smart Festival Parking &amp; Urban Mobility System</p>
          </div>
          <p className="ps-footer-note">
            Amazon Winter Hacks · Prepared for AWS Amplify, API Gateway,
            Lambda, DynamoDB, Cognito, CloudWatch, SNS &amp; Kinesis Video
            Streams. Demo availability, map pins, and indoor movement are
            simulated.
          </p>
        </div>
      </footer>
    </div>
  )
}

export default AppShell
