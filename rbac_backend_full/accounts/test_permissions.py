"""Direct unit tests for accounts.permissions.RolePermission."""
from types import SimpleNamespace

from django.test import SimpleTestCase

from .permissions import RolePermission


class RolePermissionTests(SimpleTestCase):
    def check(self, role, allowed):
        request = SimpleNamespace(user=SimpleNamespace(role=role))
        view = SimpleNamespace(allowed_roles=allowed)
        return RolePermission().has_permission(request, view)

    def test_allows_listed_roles(self):
        self.assertTrue(self.check("admin", ["admin", "superadmin"]))
        self.assertTrue(self.check("superadmin", ["admin", "superadmin"]))

    def test_rejects_other_roles(self):
        self.assertFalse(self.check("member", ["admin", "superadmin"]))
        self.assertFalse(self.check("Admin", ["admin"]))  # match is case-sensitive
        self.assertFalse(self.check("admin", []))

    def test_uses_view_roles_not_class_default(self):
        # The class-level allowed_roles is never consulted; the view's list is.
        self.assertEqual(RolePermission.allowed_roles, [])
        self.assertTrue(self.check("member", ["member"]))

    def test_view_without_allowed_roles_raises(self):
        request = SimpleNamespace(user=SimpleNamespace(role="admin"))
        with self.assertRaises(AttributeError):
            RolePermission().has_permission(request, SimpleNamespace())
