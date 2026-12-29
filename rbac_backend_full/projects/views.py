from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework import status
from django.shortcuts import get_object_or_404
from django.http import Http404

from accounts.permissions import RolePermission
from accounts.models import User

from .models import Project, ProjectUser
from .models import CameraFile, MatrixFile, EnvironmentalData, GaussianFile, ProjectSchedule
from .serializers import CameraFileSerializer, MatrixFileSerializer, EnvironmentalDataSerializer, GaussianFileSerializer, ProjectScheduleSerializer



# 🚀 CREATE PROJECT + USER
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated

from accounts.permissions import RolePermission
from accounts.models import User
from .models import Project, ProjectUser

from rest_framework.parsers import MultiPartParser, FormParser,JSONParser
from rest_framework.viewsets import ModelViewSet
from .serializers import ProjectSerializer
from .models import BIMData, PointCloudData, ProjectImage
from .serializers import BIMDataSerializer, PointCloudDataSerializer, ProjectImageSerializer
from django.core.files.base import ContentFile
from django.utils.text import get_valid_filename
from django.utils.dateparse import parse_date
import zipfile
import os
import csv
import io
import shutil
import tempfile
import time
from django.http import FileResponse


def as_bool(value):
    return str(value).lower() in ("true", "1", "yes", "on")


def user_can_upload_to_project(user, project):
    if user.role in ("admin", "superadmin"):
        return True
    return ProjectUser.objects.filter(project=project, user=user).exists()


def is_valid_date(value):
    try:
        return parse_date(str(value)) is not None
    except ValueError:
        return False


def delete_replaced_file(field_file, old_name):
    """Remove the previous physical file after an update replaced it."""
    if old_name and field_file.name != old_name:
        field_file.storage.delete(old_name)


class CreateProjectUserView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            username = request.data.get("username")
            password = request.data.get("password")
            sub_role = request.data.get("sub_role")

            if not username or not password or not sub_role:
                return Response({"error": "Missing required fields"}, status=400)

            if User.objects.filter(username=username).exists():
                return Response({"error": "Username already exists"}, status=400)

            # 🔥 FIX HERE
            user = User.objects.create_user(
                username=username,
                password=password
            )
            
            user.role = "member"       # ✅ required field
            user.sub_role = sub_role   # ✅ correct field
            user.is_active = True  
            user.created_by = request.user
            user.save()                # 🔥 MUST

            return Response({
                "message": "User created ✅",
                "username": user.username,
                "role": sub_role
            })

        except Exception as e:
            return Response({"error": str(e)}, status=500)
        



class CreateUserAssignProjectView(APIView):
    permission_classes = [IsAuthenticated, RolePermission]
    allowed_roles = ["admin", "superadmin"]

    def post(self, request):
        try:
            username = request.data.get("username", "").strip()
            email = request.data.get("email", "").strip()
            password = request.data.get("password")
            first_name = request.data.get("first_name", "").strip()
            last_name = request.data.get("last_name", "").strip()
            sub_role = request.data.get("sub_role")

            if not username or not password or not sub_role:
                return Response({"error": "Missing required fields: username, password, and sub_role are required"}, status=400)

            # Check if username already exists
            if User.objects.filter(username=username).exists():
                return Response({"error": "Username already exists"}, status=400)

            # Check if email already exists
            if email and User.objects.filter(email=email).exists():
                return Response({"error": "Email already exists"}, status=400)

            user = User.objects.create_user(
                username=username,
                password=password,
                email=email or "",
                first_name=first_name,
                last_name=last_name
            )

            # "admin" is a real base role (grants admin permissions); every
            # other sub_role rides on the generic "member" base role.
            user.role = "admin" if sub_role == "admin" else "member"
            user.sub_role = sub_role
            user.is_active = True
            user.created_by = request.user
            user.save()

            return Response({
                "message": "User created successfully",
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "first_name": user.first_name,
                "last_name": user.last_name,
                "sub_role": user.sub_role
            }, status=201)

        except Exception as e:
            return Response({"error": str(e)}, status=500)

# 🚀 CREATE PROJECT ONLY
class CreateProjectView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            project_name = request.data.get("project_name")
            description = request.data.get("description")
            # Accept both field names for compatibility
            start = request.data.get("start") or request.data.get("start_date")
            end = request.data.get("end") or request.data.get("end_date")
            latitude = request.data.get("latitude")
            longitude = request.data.get("longitude")
            footprint_area = request.data.get("footprint_area")

            if not project_name:
                return Response({"error": "Project name required"}, status=400)
            if not start or not end:
                return Response({"error": "Start date and End date are required"}, status=400)

            project = Project.objects.create(
                 project_name=project_name,
                 description=description,
                 start=start,
                 end=end,
                 latitude=latitude,
                 longitude=longitude,
                 footprint_area=footprint_area,
                 image=request.FILES.get("image"),
                 )

            return Response({
                "message": "Project created ✅",
                "project_id": project.id
            })

        except Exception as e:
            return Response({"error": str(e)}, status=500)



# 📊 LIST PROJECTS (FIXED FOR MULTIPLE USERS)
class ProjectListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        data = []

        projects = Project.objects.all().order_by("-id")

        for p in projects:
            project_users = ProjectUser.objects.filter(project=p)

            data.append({
    "id": p.id,
    "slug": p.slug,
    "project_name": p.project_name,
    "description": p.description,
    "start": p.start,
    "end": p.end,
    "latitude": str(p.latitude) if p.latitude is not None else None,
    "longitude": str(p.longitude) if p.longitude is not None else None,
    "altitude": p.altitude,
    "scale": p.scale,
    "zoom": p.zoom,
    "footprint_area": p.footprint_area,
    "image": request.build_absolute_uri(p.image.url)
        if p.image and hasattr(p.image, "url")
        else None,



                # 🔥 SEND ALL USERS
                "users": [
                    {
                        "id": pu.user.id,
                        "username": pu.user.username
                    }
                    for pu in project_users
                ],

                "joined": None,

                # Used by the dashboard to show BIM/Cloud/Images badges and x/3 count
                "bimdata_set": list(p.bimdata_set.values_list("id", flat=True)),
                "pointclouddata_set": list(p.pointclouddata_set.values_list("id", flat=True)),
                "images_set": list(p.projectimage_set.values_list("id", flat=True)),
            })

        return Response(data)

# ✏️ UPDATE PROJECT
class UpdateProjectView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def put(self, request, pk=None):
        return self.update_project(request, pk)

    def patch(self, request, pk=None):
        return self.update_project(request, pk)

    def update_project(self, request, pk):
        try:
            # Try to get by slug first, then by ID
            try:
                project = Project.objects.get(slug=pk)
            except Project.DoesNotExist:
                project = get_object_or_404(Project, id=pk)

            new_project_name = request.data.get("project_name")
            if new_project_name:
                project.project_name = new_project_name
                project.slug = None  # Reset slug to auto-generate from new name

            project.description = request.data.get(
                 "description",
                  project.description
                  )
            project.start = request.data.get(
                 "start",
                 request.data.get("start_date", project.start)
                 )
            project.end = request.data.get(
                 "end",
                 request.data.get("end_date", project.end)
                 )

            latitude = request.data.get("latitude")
            longitude = request.data.get("longitude")
            if latitude is not None:
                project.latitude = latitude
            if longitude is not None:
                project.longitude = longitude

            altitude = request.data.get("altitude")
            scale = request.data.get("scale")
            zoom = request.data.get("zoom")
            footprint_area = request.data.get("footprint_area")
            if altitude is not None:
                project.altitude = altitude
            if scale is not None:
                project.scale = scale
            if zoom is not None:
                project.zoom = zoom
            if footprint_area is not None:
                project.footprint_area = footprint_area

            old_image = project.image.name
            if request.FILES.get("image"):
                project.image = request.FILES["image"]

            project.save()
            delete_replaced_file(project.image, old_image)

            image_url = None
            if project.image and hasattr(project.image, 'url'):
                image_url = request.build_absolute_uri(project.image.url)

            return Response({
                "message": "Project updated successfully",
                "slug": project.slug,
                "image": image_url,
                "id": project.id,
                "project_name": project.project_name,
                "description": project.description,
                "start": project.start,
                "end": project.end,
                "latitude": str(project.latitude) if project.latitude is not None else None,
                "longitude": str(project.longitude) if project.longitude is not None else None,
                "altitude": project.altitude,
                "scale": project.scale,
                "zoom": project.zoom,
                "footprint_area": project.footprint_area,
            })

        except Http404:
            raise
        except Exception as e:
            return Response({"error": str(e)}, status=500)
# 👥 LIST USERS
class UserListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            users = User.objects.exclude(role="superadmin").values("id", "username", "email", "first_name", "last_name", "sub_role", "role", "description")
            return Response(users)
        except Exception as e:
            return Response({"error": str(e)}, status=500)


# 👤 USER DETAIL (GET/PUT/DELETE)
class UserDetailView(APIView):
    permission_classes = [IsAuthenticated, RolePermission]
    allowed_roles = ["admin", "superadmin"]

    def get(self, request, id):
        try:
            user = User.objects.get(id=id)
            return Response({
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "first_name": user.first_name,
                "last_name": user.last_name,
                "sub_role": user.sub_role,
                "role": user.role,
                "description": user.description or "",
            })
        except User.DoesNotExist:
            return Response({"error": "User not found"}, status=404)
        except Exception as e:
            return Response({"error": str(e)}, status=500)

    def put(self, request, id):
        try:
            user = User.objects.get(id=id)

            # Update fields
            user.email = request.data.get("email", user.email)
            user.first_name = request.data.get("first_name", user.first_name)
            user.last_name = request.data.get("last_name", user.last_name)
            user.sub_role = request.data.get("sub_role", user.sub_role)
            user.description = request.data.get("description", user.description or "")

            user.save()

            return Response({
                "message": "User updated successfully",
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "first_name": user.first_name,
                "last_name": user.last_name,
                "sub_role": user.sub_role,
                "role": user.role,
                "description": user.description or "",
            })
        except User.DoesNotExist:
            return Response({"error": "User not found"}, status=404)
        except Exception as e:
            return Response({"error": str(e)}, status=500)

    def delete(self, request, id):
        try:
            user = User.objects.get(id=id)

            if user.role == "superadmin":
                return Response({"error": "Cannot delete a Super Admin"}, status=400)

            if user.id == request.user.id:
                return Response({"error": "You cannot delete your own account"}, status=400)

            user.delete()
            return Response({"message": "Contributor deleted successfully"})
        except User.DoesNotExist:
            return Response({"error": "User not found"}, status=404)
        except Exception as e:
            return Response({"error": str(e)}, status=500)



# ➕ ASSIGN MULTIPLE USERS TO PROJECT
class AssignUserToProjectView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            project_id = request.data.get("project_id")
            user_ids = request.data.get("user_ids", [])

            if not project_id or not user_ids:
                return Response({"error": "Missing data"}, status=400)

            project = get_object_or_404(Project, id=project_id)

            for uid in user_ids:
                user = get_object_or_404(User, id=uid)

                # 🔥 avoid duplicate
                ProjectUser.objects.get_or_create(
                    project=project,
                    user=user
                )

            return Response({"message": "Users assigned ✅"})

        except Http404:
            raise
        except Exception as e:
            return Response({"error": str(e)}, status=500)
        

# ❌ REMOVE USER FROM PROJECT
class RemoveUserFromProjectView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            project_id = request.data.get("project_id")
            user_id = request.data.get("user_id")

            if not project_id or not user_id:
                return Response({"error": "Missing data"}, status=400)

            pu = get_object_or_404(
                ProjectUser,
                project_id=project_id,
                user_id=user_id
            )

            pu.delete()

            return Response({"message": "User removed ✅"})

        except Http404:
            raise
        except Exception as e:
            return Response({"error": str(e)}, status=500)


# 🗑 DELETE FULL PROJECT
class DeleteProjectView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        try:
            project = get_object_or_404(Project, id=pk)

            # 🔥 delete all relations
            ProjectUser.objects.filter(project=project).delete()

            # The cascade only deletes the rows, so collect the uploaded files
            # now and remove them once the rows are really gone.
            files = []
            for model, field in ((BIMData, "file"), (PointCloudData, "file"), (ProjectImage, "image"),
                                 (CameraFile, "file"), (MatrixFile, "file"), (GaussianFile, "file")):
                for obj in model.objects.filter(project=project):
                    if getattr(obj, field):
                        files.append(getattr(obj, field))
            if project.image:
                files.append(project.image)

            # 🔥 delete project
            project.delete()

            for f in files:
                f.storage.delete(f.name)

            return Response({"message": "Project deleted ✅"})

        except Http404:
            raise
        except Exception as e:
            return Response({"error": str(e)}, status=500)
        

# 🔥 UPDATE USER ROLE
class UpdateUserRoleView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request, user_id):
        try:
            user = get_object_or_404(User, id=user_id)

            sub_role = request.data.get("sub_role")

            if not sub_role:
                return Response({"error": "Role required"}, status=400)

            if sub_role not in ["project_manager", "project_engineer", "data_contributor"]:
                return Response({"error": "Invalid role"}, status=400)

            user.sub_role = sub_role
            user.save()

            return Response({
                "message": "Role updated ✅",
                "username": user.username,
                "new_role": sub_role
            })

        except Http404:
            raise
        except Exception as e:
            return Response({"error": str(e)}, status=500)
        

        
#ithu full ah datacontributor ..
class ProjectViewSet(ModelViewSet):
    queryset = Project.objects.all()
    serializer_class = ProjectSerializer
    parser_classes = [MultiPartParser, FormParser]


class ProjectImageView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request, project_id):
        data = ProjectImage.objects.filter(project_id=project_id)
        batch_name = request.query_params.get("batch_name")
        if batch_name:
            data = data.filter(batch_name=batch_name)
        serializer = ProjectImageSerializer(data, many=True, context={"request": request})
        return Response(serializer.data)

    def post(self, request, project_id):
        project = get_object_or_404(Project, id=project_id)
        if not user_can_upload_to_project(request.user, project):
            return Response({"error": "You are not assigned to this project"}, status=403)

        zip_file = request.FILES.get("zip_file")
        upload_date = request.data.get("date")
        requested_batch_name = request.data.get("batch_name")

        if not zip_file:
            return Response({"zip_file": "This field is required."}, status=400)

        if upload_date and not is_valid_date(upload_date):
            return Response({"date": "Enter a valid date (YYYY-MM-DD)."}, status=400)

        if not zipfile.is_zipfile(zip_file):
            return Response({"zip_file": "Upload must be a valid ZIP file."}, status=400)

        zip_file.seek(0)
        created_images = []
        allowed_extensions = [".jpg", ".jpeg", ".png", ".bmp", ".gif", ".tif", ".tiff", ".webp"]
        if requested_batch_name:
            batch_name = get_valid_filename(requested_batch_name)
        else:
            batch_name = os.path.splitext(get_valid_filename(zip_file.name or ""))[0]

        with zipfile.ZipFile(zip_file) as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue

                relative_path = info.filename.replace("\\", "/").strip("/")
                filename = os.path.basename(relative_path)
                if not filename:
                    continue

                ext = os.path.splitext(filename)[1].lower()
                if ext not in allowed_extensions:
                    continue

                content = zf.read(info)
                safe_path = "/".join(
                    [get_valid_filename(part) for part in relative_path.split("/") if part]
                )
                save_name = f"{batch_name}/{safe_path}" if batch_name else safe_path
                content_file = ContentFile(content, name=get_valid_filename(filename))

                image_record = ProjectImage(
                    project=project,
                    batch_name=batch_name,
                    original_name=filename,
                    original_path=relative_path,
                    date=upload_date if upload_date else None,
                )
                image_record.image.save(save_name, content_file, save=True)
                created_images.append(image_record)

        if not created_images:
            return Response({"zip_file": "ZIP archive did not contain any supported image files."}, status=400)

        serializer = ProjectImageSerializer(
            created_images,
            many=True,
            context={"request": request},
        )
        return Response(serializer.data)

    def delete(self, request, project_id):
        batch_name = request.query_params.get("batch_name")
        if not batch_name:
            return Response(
                {"batch_name": "This field is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        images = ProjectImage.objects.filter(
            project_id=project_id,
            batch_name=batch_name,
        )
        if not images.exists():
            return Response(
                {"error": "No images found for that folder."},
                status=status.HTTP_404_NOT_FOUND,
            )

        for image in images:
            if image.image:
                image.image.delete(save=False)
        images.delete()

        return Response({"message": "Deleted"})


class CameraFileView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request, project_id):
        data = CameraFile.objects.filter(project_id=project_id)
        batch_name = request.query_params.get("batch_name")
        if batch_name:
            data = data.filter(batch_name=batch_name)
        data = data.order_by("-is_latest", "-date", "-id")
        serializer = CameraFileSerializer(data, many=True, context={"request": request})
        return Response(serializer.data)

    def post(self, request, project_id):
        project = get_object_or_404(Project, id=project_id)
        if not user_can_upload_to_project(request.user, project):
            return Response({"error": "You are not assigned to this project"}, status=403)

        batch_name = request.data.get("batch_name")
        if not batch_name:
            return Response({"batch_name": "This field is required."}, status=400)

        is_latest = as_bool(request.data.get("is_latest"))
        serializer = CameraFileSerializer(data=request.data, context={"request": request})

        if serializer.is_valid():
            if is_latest:
                CameraFile.objects.filter(project=project, batch_name=batch_name).update(is_latest=False)
            serializer.save(project=project)
            return Response(serializer.data)

        return Response(serializer.errors, status=400)


class CameraDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        try:
            obj = CameraFile.objects.get(id=pk)
        except CameraFile.DoesNotExist:
            return Response({"error": "Camera file not found"}, status=404)

        was_latest = obj.is_latest
        if obj.file:
            obj.file.delete(save=False)
        obj.delete()

        promoted_id = None
        if was_latest:
            newest = CameraFile.objects.filter(
                project=obj.project, batch_name=obj.batch_name
            ).order_by("-date", "-id").first()
            if newest:
                newest.is_latest = True
                newest.save(update_fields=["is_latest"])
                promoted_id = newest.id

        return Response({"message": "Deleted", "promoted_latest_id": promoted_id})


class CameraUpdateView(APIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def put(self, request, pk):
        cam = get_object_or_404(CameraFile, id=pk)
        old_file = cam.file.name
        serializer = CameraFileSerializer(cam, data=request.data, partial=True)
        is_latest = as_bool(request.data.get("is_latest"))

        if serializer.is_valid():
            if is_latest:
                CameraFile.objects.filter(
                    project=cam.project, batch_name=cam.batch_name
                ).exclude(id=cam.id).update(is_latest=False)
            serializer.save()
            delete_replaced_file(serializer.instance.file, old_file)
            return Response(serializer.data)

        return Response(serializer.errors, status=400)


class MatrixFileView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request, project_id):
        data = MatrixFile.objects.filter(project_id=project_id)
        batch_name = request.query_params.get("batch_name")
        if batch_name:
            data = data.filter(batch_name=batch_name)
        data = data.order_by("-is_latest", "-date", "-id")
        serializer = MatrixFileSerializer(data, many=True, context={"request": request})
        return Response(serializer.data)

    def post(self, request, project_id):
        project = get_object_or_404(Project, id=project_id)
        if not user_can_upload_to_project(request.user, project):
            return Response({"error": "You are not assigned to this project"}, status=403)

        batch_name = request.data.get("batch_name")
        if not batch_name:
            return Response({"batch_name": "This field is required."}, status=400)

        is_latest = as_bool(request.data.get("is_latest"))
        serializer = MatrixFileSerializer(data=request.data, context={"request": request})

        if serializer.is_valid():
            if is_latest:
                MatrixFile.objects.filter(project=project, batch_name=batch_name).update(is_latest=False)
            serializer.save(project=project)
            return Response(serializer.data)

        return Response(serializer.errors, status=400)


class MatrixDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        try:
            obj = MatrixFile.objects.get(id=pk)
        except MatrixFile.DoesNotExist:
            return Response({"error": "Matrix file not found"}, status=404)

        was_latest = obj.is_latest
        if obj.file:
            obj.file.delete(save=False)
        obj.delete()

        promoted_id = None
        if was_latest:
            newest = MatrixFile.objects.filter(
                project=obj.project, batch_name=obj.batch_name
            ).order_by("-date", "-id").first()
            if newest:
                newest.is_latest = True
                newest.save(update_fields=["is_latest"])
                promoted_id = newest.id

        return Response({"message": "Deleted", "promoted_latest_id": promoted_id})


class MatrixUpdateView(APIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def put(self, request, pk):
        mat = get_object_or_404(MatrixFile, id=pk)
        old_file = mat.file.name
        serializer = MatrixFileSerializer(mat, data=request.data, partial=True)
        is_latest = as_bool(request.data.get("is_latest"))

        if serializer.is_valid():
            if is_latest:
                MatrixFile.objects.filter(
                    project=mat.project, batch_name=mat.batch_name
                ).exclude(id=mat.id).update(is_latest=False)
            serializer.save()
            delete_replaced_file(serializer.instance.file, old_file)
            return Response(serializer.data)

        return Response(serializer.errors, status=400)


class BIMDataView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request, project_id):
        data = BIMData.objects.filter(project_id=project_id).order_by("-is_latest", "-date", "-id")
        serializer = BIMDataSerializer(data, many=True, context={"request": request})
        return Response(serializer.data)

    def post(self, request, project_id):
        project = get_object_or_404(Project, id=project_id)
        if not user_can_upload_to_project(request.user, project):
            return Response({"error": "You are not assigned to this project"}, status=403)

        is_latest = as_bool(request.data.get("is_latest"))

        serializer = BIMDataSerializer(data=request.data, context={"request": request})

        if serializer.is_valid():
            if is_latest:
                BIMData.objects.filter(project=project).update(is_latest=False)
            serializer.save(project=project)
            return Response(serializer.data)

        return Response(serializer.errors, status=400)


class BIMDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        try:
            obj = BIMData.objects.get(id=pk)
        except BIMData.DoesNotExist:
            return Response({"error": "BIM file not found"}, status=404)

        siblings = BIMData.objects.filter(project=obj.project).exclude(id=obj.id)
        # Don't let the project be left with zero BIM files — steer to Edit.
        if not siblings.exists():
            return Response(
                {"error": "Cannot delete the only BIM file for this project. "
                          "Use Edit to replace it instead."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        was_latest = obj.is_latest
        if obj.file:
            obj.file.delete(save=False)  # remove the physical file too
        obj.delete()

        # If we removed the latest version, promote the newest remaining one.
        promoted_id = None
        if was_latest:
            newest = siblings.order_by("-date", "-id").first()
            if newest:
                BIMData.objects.filter(project=obj.project).update(is_latest=False)
                newest.is_latest = True
                newest.save(update_fields=["is_latest"])
                promoted_id = newest.id

        return Response({"message": "Deleted", "promoted_latest_id": promoted_id})


class PointCloudDataView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request, project_id):
        data = PointCloudData.objects.filter(project_id=project_id).order_by("-is_latest", "-date", "-id")
        serializer = PointCloudDataSerializer(data, many=True, context={"request": request})
        return Response(serializer.data)

    def post(self, request, project_id):
        project = get_object_or_404(Project, id=project_id)
        if not user_can_upload_to_project(request.user, project):
            return Response({"error": "You are not assigned to this project"}, status=403)

        is_latest = as_bool(request.data.get("is_latest"))

        serializer = PointCloudDataSerializer(data=request.data, context={"request": request})

        if serializer.is_valid():
            if is_latest:
                PointCloudData.objects.filter(project=project).update(is_latest=False)
            serializer.save(project=project)
            return Response(serializer.data)

        return Response(serializer.errors, status=400)


class PointCloudDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        try:
            obj = PointCloudData.objects.get(id=pk)
        except PointCloudData.DoesNotExist:
            return Response({"error": "Point cloud not found"}, status=404)

        siblings = PointCloudData.objects.filter(project=obj.project).exclude(id=obj.id)
        if not siblings.exists():
            return Response(
                {"error": "Cannot delete the only point cloud for this project. "
                          "Use Edit to replace it instead."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        was_latest = obj.is_latest
        if obj.file:
            obj.file.delete(save=False)
        obj.delete()

        promoted_id = None
        if was_latest:
            newest = siblings.order_by("-date", "-id").first()
            if newest:
                PointCloudData.objects.filter(project=obj.project).update(is_latest=False)
                newest.is_latest = True
                newest.save(update_fields=["is_latest"])
                promoted_id = newest.id

        return Response({"message": "Deleted", "promoted_latest_id": promoted_id})


class ProjectImageDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        try:
            obj = ProjectImage.objects.get(id=pk)
        except ProjectImage.DoesNotExist:
            return Response({"error": "Image not found"}, status=404)
        if obj.image:
            obj.image.delete(save=False)
        obj.delete()
        return Response({"message": "Deleted"})
    
class BIMUpdateView(APIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def put(self, request, pk):
        bim = get_object_or_404(BIMData, id=pk)
        old_file = bim.file.name
        serializer = BIMDataSerializer(bim, data=request.data, partial=True)
        is_latest = as_bool(request.data.get("is_latest"))

        if serializer.is_valid():
            if is_latest:
                BIMData.objects.filter(project=bim.project).exclude(id=bim.id).update(is_latest=False)
            serializer.save()
            delete_replaced_file(serializer.instance.file, old_file)
            return Response(serializer.data)

        return Response(serializer.errors, status=400)
    

class PointCloudUpdateView(APIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def put(self, request, pk):
        pc = get_object_or_404(PointCloudData, id=pk)
        old_file = pc.file.name
        serializer = PointCloudDataSerializer(pc, data=request.data, partial=True)
        is_latest = as_bool(request.data.get("is_latest"))

        if serializer.is_valid():
            if is_latest:
                PointCloudData.objects.filter(project=pc.project).exclude(id=pc.id).update(is_latest=False)
            serializer.save()
            delete_replaced_file(serializer.instance.file, old_file)
            return Response(serializer.data)

        return Response(serializer.errors, status=400)

class EnvironmentalDataView(APIView):
    """GET: every saved environmental dataset for the project (newest date
    first), or just one date with ?date=YYYY-MM-DD.
    POST: create or replace the dataset for `date` (one per project/date)."""
    parser_classes = [JSONParser]

    def get(self, request, project_id):
        data = EnvironmentalData.objects.filter(project_id=project_id)
        date = request.query_params.get("date")
        if date:
            if not is_valid_date(date):
                return Response({"date": "Enter a valid date (YYYY-MM-DD)."}, status=400)
            data = data.filter(date=date)
        serializer = EnvironmentalDataSerializer(data.order_by("-date", "-id"), many=True)
        return Response(serializer.data)

    def post(self, request, project_id):
        project = get_object_or_404(Project, id=project_id)
        if not user_can_upload_to_project(request.user, project):
            return Response({"error": "You are not assigned to this project"}, status=403)

        date = request.data.get("date")
        if not date:
            return Response({"date": "This field is required."}, status=400)
        if not is_valid_date(date):
            return Response({"date": "Enter a valid date (YYYY-MM-DD)."}, status=400)

        existing = EnvironmentalData.objects.filter(project=project, date=date).first()
        serializer = EnvironmentalDataSerializer(existing, data=request.data)
        if serializer.is_valid():
            serializer.save(project=project)
            return Response(serializer.data)
        return Response(serializer.errors, status=400)


class EnvironmentalDataDeleteView(APIView):
    def delete(self, request, pk):
        obj = get_object_or_404(EnvironmentalData, id=pk)
        if not user_can_upload_to_project(request.user, obj.project):
            return Response({"error": "You are not assigned to this project"}, status=403)
        obj.delete()
        return Response({"message": "Deleted"})


class GaussianFileView(APIView):
    """GET: the project's Gaussian-splatting files (newest date first),
    optionally filtered with ?kind=points3d|cameras|trained_ply.
    POST (multipart): upload one file with `kind` and `date`."""
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request, project_id):
        data = GaussianFile.objects.filter(project_id=project_id)
        kind = request.query_params.get("kind")
        if kind:
            data = data.filter(kind=kind)
        serializer = GaussianFileSerializer(
            data.order_by("-date", "-uploaded_at", "-id"), many=True, context={"request": request}
        )
        return Response(serializer.data)

    def post(self, request, project_id):
        project = get_object_or_404(Project, id=project_id)
        if not user_can_upload_to_project(request.user, project):
            return Response({"error": "You are not assigned to this project"}, status=403)

        serializer = GaussianFileSerializer(data=request.data, context={"request": request})
        if serializer.is_valid():
            upload = request.FILES.get("file")
            serializer.save(project=project, original_name=getattr(upload, "name", ""))
            return Response(serializer.data)
        return Response(serializer.errors, status=400)


class GaussianFileUpdateView(APIView):
    """PUT (multipart): change a Gaussian file's date and/or replace its file."""
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def put(self, request, pk):
        obj = get_object_or_404(GaussianFile, id=pk)
        if not user_can_upload_to_project(request.user, obj.project):
            return Response({"error": "You are not assigned to this project"}, status=403)
        old_file = obj.file.name
        serializer = GaussianFileSerializer(
            obj, data=request.data, partial=True, context={"request": request}
        )
        if serializer.is_valid():
            upload = request.FILES.get("file")
            extra = {"original_name": upload.name} if upload else {}
            serializer.save(**extra)
            delete_replaced_file(serializer.instance.file, old_file)
            return Response(serializer.data)
        return Response(serializer.errors, status=400)


class GaussianFileDeleteView(APIView):
    def delete(self, request, pk):
        obj = get_object_or_404(GaussianFile, id=pk)
        if not user_can_upload_to_project(request.user, obj.project):
            return Response({"error": "You are not assigned to this project"}, status=403)
        if obj.file:
            obj.file.delete(save=False)
        obj.delete()
        return Response({"message": "Deleted"})


class ProjectScheduleView(APIView):
    """GET: the project's schedule (null when none uploaded).
    PUT: create or replace it with {file_name, activities, meta}.
    DELETE: remove it."""
    parser_classes = [JSONParser]

    def get(self, request, project_id):
        schedule = ProjectSchedule.objects.filter(project_id=project_id).first()
        return Response(ProjectScheduleSerializer(schedule).data if schedule else None)

    def put(self, request, project_id):
        project = get_object_or_404(Project, id=project_id)
        if not user_can_upload_to_project(request.user, project):
            return Response({"error": "You are not assigned to this project"}, status=403)

        existing = ProjectSchedule.objects.filter(project=project).first()
        serializer = ProjectScheduleSerializer(existing, data=request.data)
        if serializer.is_valid():
            # Keep the user's schedule-level -> IFC-storey mapping when the
            # schedule file is replaced.
            meta = serializer.validated_data.get("meta") or {}
            old_map = (existing.meta or {}).get("level_map") if existing else None
            if old_map and "level_map" not in meta:
                serializer.validated_data["meta"] = {**meta, "level_map": old_map}
            serializer.save(project=project, uploaded_by=request.user)
            return Response(serializer.data)
        return Response(serializer.errors, status=400)

    def patch(self, request, project_id):
        """Update only the schedule-level -> IFC-storey mapping:
        {level_map: {"Basement 1": "B1F", ...}}."""
        project = get_object_or_404(Project, id=project_id)
        if not user_can_upload_to_project(request.user, project):
            return Response({"error": "You are not assigned to this project"}, status=403)
        schedule = get_object_or_404(ProjectSchedule, project=project)
        level_map = request.data.get("level_map")
        if not isinstance(level_map, dict) or not all(
            isinstance(k, str) and isinstance(v, str) for k, v in level_map.items()
        ):
            return Response({"level_map": "Must be an object of {schedule level: IFC level}."}, status=400)
        schedule.meta = {**(schedule.meta or {}), "level_map": {k: v for k, v in level_map.items() if v}}
        schedule.save(update_fields=["meta"])
        return Response(ProjectScheduleSerializer(schedule).data)

    def delete(self, request, project_id):
        project = get_object_or_404(Project, id=project_id)
        if not user_can_upload_to_project(request.user, project):
            return Response({"error": "You are not assigned to this project"}, status=403)
        ProjectSchedule.objects.filter(project=project).delete()
        return Response({"message": "Deleted"})


# ── Download everything data contributors uploaded for a project ─────────────
DOWNLOAD_ROLES = ("project_manager", "project_engineer")


def effective_role(user):
    # Contributor accounts are stored as role="member" with the real role in sub_role.
    return (user.sub_role or user.role or "").lower()


def unique_arcname(arcname, used):
    """Return arcname, suffixed " (2)", " (3)", ... if the ZIP already has it."""
    base, ext = os.path.splitext(arcname)
    candidate, n = arcname, 2
    while candidate in used:
        candidate = f"{base} ({n}){ext}"
        n += 1
    used.add(candidate)
    return candidate


def safe_part(value, fallback):
    """A folder name for the ZIP that can't escape its parent folder."""
    text = str(value or "").strip()
    try:
        return get_valid_filename(text) if text else fallback
    except Exception:  # get_valid_filename raises on names like ".."
        return fallback


class ProjectDataDownloadView(APIView):
    """GET: a ZIP of every file data contributors uploaded to the project
    (BIM, point clouds, camera/matrix files, images, Gaussian files) plus the
    environmental data as one CSV per date. Project managers/engineers only."""
    permission_classes = [IsAuthenticated]

    # Large binaries (point clouds, PLYs) barely compress: store them as-is.
    STORE_ABOVE_BYTES = 50 * 1024 * 1024

    def get(self, request, project_id):
        if effective_role(request.user) not in DOWNLOAD_ROLES:
            return Response({"error": "Only project managers and project engineers can download project data"}, status=403)
        project = get_object_or_404(Project, id=project_id)

        entries = []  # (folder, field_file, preferred name)
        for obj in BIMData.objects.filter(project=project).order_by("date", "id"):
            entries.append(("bim", obj.file, None))
        for obj in PointCloudData.objects.filter(project=project).order_by("date", "id"):
            entries.append(("pointcloud", obj.file, None))
        for obj in CameraFile.objects.filter(project=project).order_by("date", "id"):
            entries.append((f"camera/{safe_part(obj.batch_name, 'files')}", obj.file, None))
        for obj in MatrixFile.objects.filter(project=project).order_by("date", "id"):
            entries.append((f"matrix/{safe_part(obj.batch_name, 'files')}", obj.file, None))
        for obj in ProjectImage.objects.filter(project=project).order_by("id"):
            entries.append((f"images/{safe_part(obj.batch_name, 'unsorted')}", obj.image, obj.original_name))
        for obj in GaussianFile.objects.filter(project=project).order_by("date", "id"):
            entries.append((f"gaussian/{obj.kind}", obj.file, obj.original_name))

        environmental = list(EnvironmentalData.objects.filter(project=project).order_by("date"))

        if not entries and not environmental:
            return Response({"error": "No data has been uploaded for this project yet"}, status=404)

        archive = tempfile.TemporaryFile()
        used = set()
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, allowZip64=True) as zf:
            for folder, field_file, preferred in entries:
                if not field_file or not field_file.name:
                    continue
                name = os.path.basename(preferred or field_file.name)
                arcname = unique_arcname(f"{folder}/{name}", used)
                try:
                    info = zipfile.ZipInfo(arcname, date_time=time.localtime()[:6])
                    info.compress_type = (
                        zipfile.ZIP_STORED if field_file.size > self.STORE_ABOVE_BYTES else zipfile.ZIP_DEFLATED
                    )
                    with field_file.open("rb") as src, zf.open(info, "w", force_zip64=True) as dst:
                        shutil.copyfileobj(src, dst, 1024 * 1024)
                except (FileNotFoundError, OSError):
                    # The DB row outlived its file on disk: skip it.
                    used.discard(arcname)
                    continue

            for env in environmental:
                columns = list(env.columns or [])
                buf = io.StringIO()
                writer = csv.writer(buf)
                writer.writerow(["camera_id", *columns])
                for camera_id, values in (env.rows or {}).items():
                    values = values or {}
                    writer.writerow([camera_id, *[values.get(c, "") for c in columns]])
                zf.writestr(unique_arcname(f"environmental/{env.date}.csv", used), buf.getvalue())

        archive.seek(0)
        filename = f"{project.slug or 'project'}-data.zip"
        return FileResponse(archive, as_attachment=True, filename=filename, content_type="application/zip")
