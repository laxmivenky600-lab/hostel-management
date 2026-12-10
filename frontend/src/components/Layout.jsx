import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  IndianRupee,
  Clock,
  FileSpreadsheet,
  MessageSquare,
  Settings,
  LogOut,
  Menu,
  X,
  Building2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/students', label: 'Students', icon: Users },
  { to: '/payments', label: 'Record Payment', icon: IndianRupee },
  { to: '/pending-fees', label: 'Pending Fees', icon: Clock },
  { to: '/reports', label: 'Reports', icon: FileSpreadsheet },
  { to: '/reminders', label: 'WhatsApp', icon: MessageSquare },
  { to: '/settings/voice-reminder', label: 'Settings', icon: Settings }
];

export default function Layout({ children }) {
  const { admin, logout } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  function isActive(path) {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col">
      {/* Top Header */}
      <header className="bg-navy-800 text-white shadow-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden p-2 rounded-lg hover:bg-navy-700"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
            <Link to="/" className="flex items-center gap-2.5 font-bold text-xl">
              <Building2 className="w-7 h-7 text-blue-200" />
              <span>Hostel Manager</span>
            </Link>
          </div>

          <div className="flex items-center gap-4">
            <span className="hidden sm:inline text-sm text-blue-100 font-medium">
              {admin?.name || admin?.email}
            </span>
            <button
              type="button"
              onClick={logout}
              className="flex items-center gap-2 bg-navy-700 hover:bg-navy-600 px-3.5 py-2 rounded-lg text-sm font-semibold"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* Desktop Navigation Bar */}
        <nav className="hidden lg:block bg-navy-900 border-t border-navy-700">
          <div className="max-w-7xl mx-auto px-6 flex items-center gap-2 py-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-base font-semibold ${
                    active
                      ? 'bg-white text-navy-900'
                      : 'text-blue-100 hover:bg-navy-700 hover:text-white'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <nav className="lg:hidden bg-navy-900 border-t border-navy-700 px-4 py-3 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl text-base font-semibold ${
                    active
                      ? 'bg-white text-navy-900'
                      : 'text-blue-100 hover:bg-navy-700 hover:text-white'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-8">
        {children}
      </main>

      {/* Mobile Bottom Quick Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 z-30 grid grid-cols-4">
        {[
          { to: '/', label: 'Home', icon: LayoutDashboard },
          { to: '/students', label: 'Students', icon: Users },
          { to: '/payments', label: 'Pay Fee', icon: IndianRupee },
          { to: '/pending-fees', label: 'Pending', icon: Clock }
        ].map((item) => {
          const Icon = item.icon;
          const active = isActive(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex flex-col items-center justify-center py-2.5 text-xs font-semibold ${
                active ? 'text-navy-800 bg-navy-50' : 'text-slate-600'
              }`}
            >
              <Icon className="w-5 h-5 mb-1" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
