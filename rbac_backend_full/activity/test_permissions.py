"""Direct unit tests for activity.permissions.

activity/tests.py exercises these helpers indirectly through the API; these
tests pin down each rule on its own so a regression points at the right line.
"""
from types import SimpleNamespace

from django.contrib.auth.models import AnonymousUser
from django.test import TestCase

from accounts.models import User

from .models import ActivityLog
from .permissions import (
    ActivityLogPermission,
    SuperAdminPermission,
    admin_scope_q,
    can_view_logs,
    created_by_admin_q,
    effective_role,
    unlinked_q,
    visible_logs,
)


def _req(user):
    return SimpleNamespace(user=user)


class EffectiveRoleTests(TestCase):
    def test_sub_role_wins_over_role(self):
        self.assertEqual(effective_role(SimpleNamespace(role="member", sub_role="project_engineer")),
                         "project_engineer")

    def test_falls_back_to_role_and_lowercases(self):
        self.assertEqual(effective_role(SimpleNamespace(role="SuperAdmin", sub_role=None)), "superadmin")
        self.assertEqual(effective_role(SimpleNamespace(role="Admin", sub_role="")), "admin")

    def test_missing_attributes_give_empty_string(self):
        self.assertEqual(effective_role(SimpleNamespace()), "")
        self.assertEqual(effective_role(AnonymousUser()), "")


class CanViewLogsAndPermissionClassTests(TestCase):
    def setUp(self):
        self.su = User.objects.create_user("su", "su@x.com", "p", role="superadmin")
        self.admin = User.objects.create_user("ad", "ad@x.com", "p", role="admin")
        self.sub_admin = User.objects.create_user("sa", "sa@x.com", "p", role="member", sub_role="admin")
        self.member = User.objects.create_user("me", "me@x.com", "p", role="member", sub_role="viewer")

    def test_can_view_logs(self):
        self.assertTrue(can_view_logs(self.su))
        self.assertTrue(can_view_logs(self.admin))
        self.assertTrue(can_view_logs(self.sub_admin))
        self.assertFalse(can_view_logs(self.member))
        self.assertFalse(can_view_logs(AnonymousUser()))
        self.assertFalse(can_view_logs(None))

    def test_activity_log_permission(self):
        perm = ActivityLogPermission()
        self.assertTrue(perm.has_permission(_req(self.su), None))
        self.assertTrue(perm.has_permission(_req(self.admin), None))
        self.assertFalse(perm.has_permission(_req(self.member), None))
        self.assertFalse(perm.has_permission(_req(AnonymousUser()), None))

    def test_superadmin_permission(self):
        perm = SuperAdminPermission()
        self.assertTrue(perm.has_permission(_req(self.su), None))
        self.assertFalse(perm.has_permission(_req(self.admin), None))
        self.assertFalse(perm.has_permission(_req(self.member), None))
        self.assertFalse(perm.has_permission(_req(AnonymousUser()), None))
        self.assertFalse(perm.has_permission(_req(None), None))


class ScopeQueryTests(TestCase):
    """visible_logs / admin_scope_q / unlinked_q / created_by_admin_q against real rows."""

    def setUp(self):
        self.su = User.objects.create_user("su", "su@x.com", "p", role="superadmin")
        self.admin = User.objects.create_user("ad", "ad@x.com", "p", role="admin")
        self.admin2 = User.objects.create_user("ad2", "ad2@x.com", "p", role="member", sub_role="admin")
        self.mine = User.objects.create_user("eng", "e@x.com", "p", role="member",
                                             sub_role="project_engineer", created_by=self.admin)
        self.theirs = User.objects.create_user("pm", "pm@x.com", "p", role="member",
                                               sub_role="project_manager", created_by=self.admin2)
        self.by_su = User.objects.create_user("dc", "dc@x.com", "p", role="member",
                                              sub_role="data_contributor", created_by=self.su)
        self.orphan = User.objects.create_user("or", "or@x.com", "p", role="member", sub_role="viewer")

        def log(user, role, owner=None, name=None):
            return ActivityLog.objects.create(user=user, username=name or (user.username if user else "?"),
                                              user_role=role, owner_admin=owner, description="x")

        self.l_mine = log(self.mine, "project_engineer", owner=self.admin)
        # Recorded before the user was linked to an admin: only created_by connects it.
        self.l_mine_unowned = log(self.mine, "project_engineer")
        # User since deleted: only owner_admin connects it.
        self.l_deleted = log(None, "viewer", owner=self.admin, name="gone")
        self.l_admin_self = log(self.admin, "admin", owner=self.admin)
        self.l_theirs = log(self.theirs, "project_manager", owner=self.admin2)
        self.l_by_su = log(self.by_su, "data_contributor")
        self.l_orphan = log(self.orphan, "viewer")
        self.l_su = log(self.su, "superadmin")
        self.l_failed = log(None, "", name="unknown")

    def ids(self, qs):
        return set(qs.values_list("id", flat=True))

    def test_superadmin_sees_everything(self):
        self.assertEqual(self.ids(visible_logs(self.su)), self.ids(ActivityLog.objects.all()))

    def test_admin_sees_only_their_sub_users(self):
        self.assertEqual(self.ids(visible_logs(self.admin)),
                         {self.l_mine.id, self.l_mine_unowned.id, self.l_deleted.id})

    def test_sub_role_admin_is_scoped_like_admin(self):
        self.assertEqual(self.ids(visible_logs(self.admin2)), {self.l_theirs.id})

    def test_other_roles_see_nothing(self):
        self.assertEqual(self.ids(visible_logs(self.mine)), set())

    def test_admin_scope_q_excludes_admins_own_entries(self):
        got = self.ids(ActivityLog.objects.filter(admin_scope_q(self.admin.id)))
        self.assertEqual(got, {self.l_mine.id, self.l_mine_unowned.id, self.l_deleted.id})
        self.assertNotIn(self.l_admin_self.id, got)

    def test_unlinked_q(self):
        # Sub-role users with no admin: created by a superadmin or by nobody.
        self.assertEqual(self.ids(ActivityLog.objects.filter(unlinked_q())),
                         {self.l_by_su.id, self.l_orphan.id})

    def test_created_by_admin_q_on_users(self):
        got = set(User.objects.filter(created_by_admin_q()).values_list("username", flat=True))
        self.assertEqual(got, {"eng", "pm"})

    def test_created_by_admin_q_with_prefix(self):
        got = self.ids(ActivityLog.objects.filter(created_by_admin_q("user__")))
        self.assertEqual(got, {self.l_mine.id, self.l_mine_unowned.id, self.l_theirs.id})
