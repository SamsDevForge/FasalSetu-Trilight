import { Suspense, lazy, useState } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from 'react-router-dom';
import { useFarmData } from './context/FarmDataContext';
import Navbar from './components/Navbar';
import ErrorBoundary from './components/ErrorBoundary';
import StartupLoader from './components/StartupLoader';
import './App.css';
import './pilot.css';
const Landing = lazy(() => import('./pages/Landing'));
const Home = lazy(() => import('./pages/Home'));
const Crop = lazy(() => import('./pages/Crop'));
const Installer = lazy(() => import('./pages/Installer'));
const System = lazy(() => import('./pages/SystemStatus'));
const Weather = lazy(() => import('./pages/Weather'));
const Assistant = lazy(() => import('./pages/ChatAssistant'));
function Login() {
  const { post } = useFarmData();
  const [join, setJoin] = useState(false);
  return (
    <div className="gate">
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault();
          post('/login', Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <div className="line">
          <img width="42" src="/nxtyield-brand-logo.png" alt="" />
          <strong>NxTYield</strong>
        </div>
        <h1>{join ? 'Connect your farm' : 'Welcome back'}</h1>
        <p>
          {join
            ? 'Use the code from your installer. Choose a login and password, or enter your existing ones.'
            : 'Sign in to check your farm.'}
        </p>
        <label>
          Login
          <input name="login" required autoComplete="username" />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            name="password"
            minLength="12"
            placeholder="At least 12 characters"
            autoComplete={join ? 'new-password' : 'current-password'}
          />
        </label>
        {join && (
          <label>
            Handover code
            <input name="invite" required />
          </label>
        )}
        <button className="primary">{join ? 'Connect farm' : 'Sign in'}</button>
        <button type="button" onClick={() => setJoin(!join)}>
          {join ? 'Back to sign in' : 'I have a handover code'}
        </button>
      </form>
    </div>
  );
}
function Shell() {
  const { pathname } = useLocation();
  const { user, farm, live, offline, error, setError } = useFarmData();
  const landing = pathname === '/';
  const loading = <p role="status">Opening your farm…</p>;
  return (
    <div
      className={
        'app-container ' + (landing ? 'app-container--landing' : 'pilot')
      }
    >
      {landing && <StartupLoader />}
      <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={loading}>
          {landing ? (
            <Landing />
          ) : (
            <>
              {error && (
                <button
                  className="toast"
                  role="alert"
                  onClick={() => setError('')}
                >
                  {error} ×
                </button>
              )}
              {user === undefined ? (
                loading
              ) : !user ? (
                <Login />
              ) : (
                <>
                  <Navbar />
                  <main key={farm?.id} className="container stack">
                    {offline && (
                      <p className="warn" role="status">
                        Connection lost. Showing saved readings. Check the pump
                        on site.
                      </p>
                    )}
                    {farm && !live ? (
                      loading
                    ) : (
                      <Routes>
                        <Route
                          path="/install"
                          element={
                            user.staff ? (
                              <Installer />
                            ) : (
                              <Navigate to="/dashboard" replace />
                            )
                          }
                        />
                        {farm ? (
                          <>
                            <Route path="/dashboard" element={<Home />} />
                            <Route path="/crop" element={<Crop />} />
                            <Route path="/weather" element={<Weather />} />
                            <Route path="/system" element={<System />} />
                            <Route path="/chat" element={<Assistant />} />
                          </>
                        ) : (
                          <Route
                            path="/dashboard"
                            element={
                              user.staff ? (
                                <Navigate to="/install" replace />
                              ) : (
                                <p>No farm assigned. Contact your installer.</p>
                              )
                            }
                          />
                        )}
                        <Route
                          path="*"
                          element={<Navigate to="/dashboard" replace />}
                        />
                      </Routes>
                    )}
                  </main>
                </>
              )}
            </>
          )}
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
export default function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}
