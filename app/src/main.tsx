import { lazy, StrictMode, Suspense } from 'react'

// A shared verse link (/v/JHN.3.16) that an older offline copy of the team app caught: send it on to the Bible reader
const sharedVerse = /^\/v\/([^/?#]+)/.exec(location.pathname)
if (sharedVerse) location.replace(`/nau-brah-ndu-ngoi/?v=${sharedVerse[1]}`)
import { createRoot } from 'react-dom/client'
import './index.css'
import { startInstallTracking } from "./reader/install";
import { startVisitLogging } from './lib/visits'
import { startFacebookReturn } from './lib/facebook'
import { startAuthSync } from './lib/authSync'

// Same sign-in as the other apps on this site: restore the saved session and sign out here when it is cleared elsewhere
startAuthSync()
// Back from Facebook sign-in: hand the Facebook token to the server and put the page's #route back
startFacebookReturn()

// The phone remote opens on its own, so a phone that scans the code does not download the whole team app
const App = lazy(() => (location.hash.split(":")[0] === "#remote" ? import('./RemoteApp.tsx') : import('./App.tsx')))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}><App /></Suspense>
  </StrictMode>,
)

// Records where the app is opened from, for signed-in users only (see lib/visits.ts)
startVisitLogging()

// Counts this device once when this app is installed (shown on the Notes page)
startInstallTracking("church-tools")
