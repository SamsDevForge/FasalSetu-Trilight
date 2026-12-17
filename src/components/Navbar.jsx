import { Link, NavLink } from 'react-router-dom';
import { useFarmData } from '../context/FarmDataContext';
import { LogOut } from 'lucide-react';
export default function Navbar() {
  const { user, farm, chooseFarm, post } = useFarmData();
  return (
    <header className="top">
      <nav className="line wrap">
        <Link className="brand line" to="/">
          <img width="34" src="/nxtyield-brand-logo.png" alt="" />
          NxTYield
        </Link>
        <div className="tabs">
          {Object.entries({
            dashboard: 'Dashboard',
            crop: 'Crop Plan',
            weather: 'Weather',
            chat: 'Assistant',
            system: 'System',
            ...(user.staff ? { install: 'Installer' } : {}),
          }).map(([path, label]) => (
            <NavLink key={path} to={'/' + path}>
              {label}
            </NavLink>
          ))}
        </div>
        {user.farms.length > 1 && (
          <select
            aria-label="Farm"
            value={farm.id}
            onChange={(e) => chooseFarm(e.target.value)}
          >
            {user.farms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        )}
        <button
          aria-label="Sign out"
          title="Sign out"
          onClick={() => post('/logout')}
        >
          <LogOut size={17} />
        </button>
      </nav>
    </header>
  );
}
