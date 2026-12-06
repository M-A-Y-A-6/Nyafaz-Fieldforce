import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { DemoStoreProvider, useDemoStore } from './context/DemoStoreContext';
import AppShell from './components/AppShell';
import Login from './pages/Login';

// Admin Screens
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminUsers from './pages/admin/AdminUsers';

// Manager Screens
import ManagerDashboard from './pages/manager/ManagerDashboard';
import SalesExecutives from './pages/manager/SalesExecutives';
import TaskAssignment from './pages/manager/TaskAssignment';
import SalonsReports from './pages/manager/SalonsReports';

// Executive Screens
import ExecutiveCalendar from './pages/executive/ExecutiveCalendar';
import DailyTasks from './pages/executive/DailyTasks';

const getDefaultRouteForRole = (role) => {
  if (role === 'admin') return '/admin/dashboard';
  if (role === 'manager') return '/manager/dashboard';
  return '/executive/calendar';
};

// Protected layout wrapper
function ProtectedRoute({ allowedRole, children }) {
  const { currentUser } = useDemoStore();
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }
  // Role mismatch redirect
  if (allowedRole && currentUser.role !== allowedRole) {
    return <Navigate to={getDefaultRouteForRole(currentUser.role)} replace />;
  }
  return <AppShell>{children}</AppShell>;
}

export default function App() {
  return (
    <DemoStoreProvider>
      <BrowserRouter>
        <Routes>
          {/* Public & Session Entry - Default page is always Login */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<Login />} />

          {/* Admin Routes */}
          <Route
            path="/admin"
            element={<Navigate to="/admin/dashboard" replace />}
          />
          <Route
            path="/admin/dashboard"
            element={
              <ProtectedRoute allowedRole="admin">
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/users"
            element={
              <ProtectedRoute allowedRole="admin">
                <AdminUsers />
              </ProtectedRoute>
            }
          />

          {/* Sales Manager Routes */}
          <Route
            path="/manager"
            element={<Navigate to="/manager/dashboard" replace />}
          />
          <Route
            path="/manager/dashboard"
            element={
              <ProtectedRoute allowedRole="manager">
                <ManagerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manager/executives"
            element={
              <ProtectedRoute allowedRole="manager">
                <SalesExecutives />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manager/assign"
            element={
              <ProtectedRoute allowedRole="manager">
                <TaskAssignment />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manager/salons"
            element={
              <ProtectedRoute allowedRole="manager">
                <SalonsReports />
              </ProtectedRoute>
            }
          />

          {/* Sales Executive Routes */}
          <Route
            path="/executive"
            element={<Navigate to="/executive/calendar" replace />}
          />
          <Route
            path="/executive/calendar"
            element={
              <ProtectedRoute allowedRole="executive">
                <ExecutiveCalendar />
              </ProtectedRoute>
            }
          />
          <Route
            path="/executive/tasks"
            element={
              <ProtectedRoute allowedRole="executive">
                <DailyTasks />
              </ProtectedRoute>
            }
          />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </DemoStoreProvider>
  );
}
