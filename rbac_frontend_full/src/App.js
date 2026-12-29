import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Navigate } from "react-router-dom";

// Auth
import Login from "./pages/auth/Login";
import ForgotPassword from "./pages/auth/ForgotPassword";

// Super Admin
import CreateAdmin from "./pages/admin/CreateAdmin";
import OrganizationManagement from "./pages/admin/OrganizationManagement";
import EditOrganization from "./pages/admin/EditOrganization";

// Admin
import Projects from "./pages/admin/Projects";
import CreateProject from "./pages/admin/CreateProject";
import EditProject from "./pages/admin/EditProject";
import ProjectContributors from "./pages/admin/ProjectContributors";
import CreateProjectContributor from "./pages/admin/CreateProjectContributor";
import EditProjectContributor from "./pages/admin/EditProjectContributor";
import ProjectManagement from "./pages/admin/ProjectManagement";
import Users from "./pages/admin/Users";
import AdminProfile from "./pages/admin/Profile";

// Member
import MemberDashboard from "./pages/member/Dashboard";
import CreateUser from "./pages/member/CreateUser";

// User
import UserDashboard from "./pages/user/Dashboard";

// Layout
import DashboardLayout from "./layouts/DashboardLayout";
import PersistentWorkspace from "./layouts/PersistentWorkspace";
import { ToastProvider } from "./components/ToastContainer";

//subroles
import ManagerDashboard from "./pages/roles/ManagerDashboard";
import EngineerDashboard from "./pages/roles/EngineerDashboard";
import DataDashboard from "./pages/roles/DataDashboard";
import SiteEngineerDashboard from "./pages/roles/SiteEngineerDashboard";

import ProjectDetailsPage from "./pages/roles/ProjectDetailsPage";
import ProjectDownloadsPage from "./pages/roles/ProjectDownloadsPage";

// Tools
import ToolsPage from "./pages/tools/ToolsPage";

import MapGroundSpike from "./pages/viewer/MapGroundSpike";
import PhotoFolders from "./pages/photos/PhotoFolders";
import PhotoFolderView from "./pages/photos/PhotoFolderView";
import PhotoUpload from "./pages/photos/PhotoUpload";
// ViewerPage / AnalyticsPage / ProgressAssessmentPage are no longer routed
// directly — PersistentWorkspace renders them as permanent, always-mounted
// siblings of <Routes> so they survive navigation between each other.
import ProgressTimelinePage from "./pages/analytics/ProgressTimelinePage";
import ProjectDashboardPage from "./pages/dashboard/ProjectDashboardPage";
import ActivityHome from "./pages/activity/ActivityHome";
import AdminActivityDetailPage from "./pages/activity/AdminActivityDetailPage";

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          {/* 🔓 Public Routes (NO layout) */}
          <Route path="/" element={<Login />} />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />

          {/* 🔐 Layout Wrapper */}
          <Route element={<DashboardLayout />}>
            {/* Super Admin */}
            <Route path="/superadmin/organizations" element={<OrganizationManagement />} />
            <Route path="/superadmin/organizations/create" element={<CreateAdmin />} />
            <Route path="/superadmin/organizations/:id/edit" element={<EditOrganization />} />
            <Route path="/organizations" element={<Navigate to="/superadmin/organizations" replace />} />
            <Route path="/superadmin" element={<Navigate to="/superadmin/organizations" replace />} />
            <Route path="/superadmin/create-admin" element={<Navigate to="/superadmin/organizations/create" replace />} />

          {/* Admin */}
          {/* No admin dashboard page: /admin (viewer header, breadcrumbs) opens Project Setup. */}
          <Route path="/admin" element={<Navigate to="/admin/projects" replace />} />
          <Route path="/admin/projects" element={<Projects />} />
          <Route path="/admin/projects/create" element={<CreateProject />} />
          <Route path="/admin/projects/:slug/edit" element={<EditProject />} />
          <Route path="/admin/project-user" element={<ProjectContributors />} />
          <Route path="/admin/project-user/create" element={<CreateProjectContributor />} />
          <Route path="/admin/project-user/:id/edit" element={<EditProjectContributor />} />
          <Route
            path="/admin/project-management"
            element={<ProjectManagement />}
          />
          <Route path="/admin/users" element={<Users />} />
          <Route path="/profile" element={<AdminProfile />} />
          <Route
            path="/admin/profile"
            element={<Navigate to="/profile" replace />}
          />

          {/* Member */}
          <Route path="/member/dashboard" element={<MemberDashboard />} />
          <Route path="/member/create-user" element={<CreateUser />} />

          {/* User */}
          <Route path="/user/dashboard" element={<UserDashboard />} />

          <Route path="/manager" element={<ManagerDashboard />} />
          <Route path="/engineer" element={<EngineerDashboard />} />
          <Route path="/data" element={<DataDashboard />} />
          <Route path="/site-engineer" element={<SiteEngineerDashboard />} />
          <Route path="/project/:slug/data" element={<ProjectDetailsPage />} />
          <Route path="/project/:slug/downloads" element={<ProjectDownloadsPage />} />

          {/* Tools */}
          <Route path="/tools" element={<ToolsPage />} />

          {/* Activity Log — superadmin & admin only (enforced server-side) */}
          <Route path="/activity" element={<ActivityHome />} />
          <Route path="/activity/admin/:adminId" element={<AdminActivityDetailPage />} />

          {/* SPIKE: MapLibre + Three.js geo map prototype */}
          <Route path="/map-spike" element={<MapGroundSpike />} />
          <Route path="/photos" element={<PhotoFolders />} />
          <Route path="/photos/:id" element={<PhotoFolderView />} />
          <Route path="/photos/upload" element={<PhotoUpload />} />
          <Route
            path="/project/:slug/data/upload-images"
            element={<PhotoUpload />}
          />
          {/* 3D Viewer, Analytics (split-screen model comparison), and
              Progress Assessment are handled by PersistentWorkspace below —
              not routed here — so they stay mounted across navigation
              between each other instead of reloading from scratch. */}
        </Route>

        {/* Progress Timeline — a standalone, stateless charts page (unlike
            Viewer/Analytics/Progress it doesn't need to stay mounted across
            navigation), so it's a normal route with its own full-screen
            Header/IconToolbar chrome instead of going through
            PersistentWorkspace or DashboardLayout. */}
        <Route path="/progress-timeline/:slug" element={<ProgressTimelinePage />} />

        {/* Project Dashboard — schedule upload + Gantt. Standalone like the
            Progress Timeline (own Header/IconToolbar chrome). */}
        <Route path="/project-dashboard/:slug" element={<ProjectDashboardPage />} />

        {/* Placeholders so React Router doesn't warn "No routes matched" —
            PersistentWorkspace does the actual rendering for these paths. */}
        <Route path="/viewer/:slug" element={null} />
        <Route path="/analytics/:slug" element={null} />
        <Route path="/progress/:slug" element={null} />
      </Routes>
      <PersistentWorkspace />
    </BrowserRouter>
    </ToastProvider>
  );
}
