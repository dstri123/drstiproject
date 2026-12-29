from django.db import models
from accounts.models import User
from django.core.exceptions import ValidationError
from django.utils.text import slugify
import os


class Project(models.Model):
    project_name = models.CharField(max_length=255)
    slug = models.SlugField(max_length=255, unique=True, db_index=True, null=True, blank=True)
    description = models.TextField()

    start = models.DateField()
    end = models.DateField()

    created_at = models.DateTimeField(auto_now_add=True)

    image = models.ImageField(
        upload_to="project_images/",
        null=True,
        blank=True
    )

    # Geolocation fields
    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True
    )
    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True
    )
    altitude = models.FloatField(null=True, blank=True)
    scale = models.FloatField(null=True, blank=True)
    zoom = models.IntegerField(null=True, blank=True)
    footprint_area = models.FloatField(null=True, blank=True)

    def save(self, *args, **kwargs):
        if not self.slug:
            # slug is unique: suffix -2, -3, ... when another project already
            # uses it (same/similar names, or names that slugify to "").
            base = slugify(self.project_name)[:240] or "project"
            slug, n = base, 2
            while Project.objects.filter(slug=slug).exclude(pk=self.pk).exists():
                slug = f"{base}-{n}"
                n += 1
            self.slug = slug
        super().save(*args, **kwargs)

    def __str__(self):
        return self.project_name


class ProjectUser(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    project = models.ForeignKey(Project, on_delete=models.CASCADE)



def validate_bim_file(value):
    allowed = [".rvt", ".ifc", ".dwg", ".nwd", ".nwc", ".fbx"]
    ext = os.path.splitext(value.name)[1].lower()

    if ext not in allowed:
        raise ValidationError("Only BIM files allowed")


def validate_pointcloud_file(value):
    allowed = [".e57", ".las", ".laz", ".plz", ".pts", ".xyz", ".ply"]
    ext = os.path.splitext(value.name)[1].lower()

    if ext not in allowed:
        raise ValidationError("Only Point Cloud files allowed")
    
def validate_camera_file(value):
    allowed = [".txt"]
    ext = os.path.splitext(value.name)[1].lower()
    if ext not in allowed:
        raise ValidationError("Only .txt camera files allowed")


def validate_matrix_file(value):
    allowed = [".json"]
    ext = os.path.splitext(value.name)[1].lower()
    if ext not in allowed:
        raise ValidationError("Only .json matrix files allowed")


class CameraFile(models.Model):
    project = models.ForeignKey(Project, on_delete=models.CASCADE)
    batch_name = models.CharField(max_length=255)
    file = models.FileField(upload_to="camera_files/", validators=[validate_camera_file])
    date = models.DateField()
    is_latest = models.BooleanField(default=False)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.batch_name} - {self.file.name}"


class MatrixFile(models.Model):
    """Alignment matrix (4x4 JSON) for the project: the viewer applies the
    latest one to the point cloud (to line it up with the BIM model) and to
    the camera positions. Not tied to an image folder; batch_name is kept
    only for files uploaded per folder before that change."""
    project = models.ForeignKey(Project, on_delete=models.CASCADE)
    batch_name = models.CharField(max_length=255, blank=True, default="")
    file = models.FileField(upload_to="matrix_files/", validators=[validate_matrix_file])
    date = models.DateField()
    is_latest = models.BooleanField(default=False)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.batch_name} - {self.file.name}"


class BIMData(models.Model):
    project = models.ForeignKey(Project, on_delete=models.CASCADE)
    description = models.CharField(max_length=255)
    file = models.FileField(
        upload_to="bim_files/",
        validators=[validate_bim_file]
    )
    date = models.DateField()
    is_latest = models.BooleanField(default=False)
    transform = models.JSONField(blank=True, null=True)


class PointCloudData(models.Model):
    project = models.ForeignKey(Project, on_delete=models.CASCADE)
    description = models.CharField(max_length=255)
    file = models.FileField(
        upload_to="pointcloud_files/",
        validators=[validate_pointcloud_file]
    )
    date = models.DateField()
    is_latest = models.BooleanField(default=False)
    transform = models.JSONField(blank=True, null=True)


class ProjectImage(models.Model):
    project = models.ForeignKey(Project, on_delete=models.CASCADE)
    image = models.ImageField(upload_to="project_images/")
    batch_name = models.CharField(max_length=255, blank=True)
    original_name = models.CharField(max_length=255, blank=True)
    original_path = models.CharField(max_length=500, blank=True)
    date = models.DateField(blank=True, null=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.original_name or self.image.name

class EnvironmentalData(models.Model):
    """Per-camera environmental readings for one project on one date.

    Entered by data contributors on the project's upload-data page and
    visualised (colour-by-column) in the viewer's camera data table.
    `rows` is keyed by camera id (the image NAME from COLMAP images.txt):
    { "DJI_0001.JPG": { "Temperature": "31.2", ... }, ... }
    """
    project = models.ForeignKey(Project, on_delete=models.CASCADE)
    date = models.DateField()
    columns = models.JSONField(default=list, blank=True)
    rows = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["project", "date"], name="unique_environmental_data_per_project_date"),
        ]

    def __str__(self):
        return f"{self.project.project_name} - {self.date}"


GAUSSIAN_FILE_EXTENSIONS = {
    "points3d": [".txt"],
    "cameras": [".txt"],
    "trained_ply": [".ply"],
}


class GaussianFile(models.Model):
    """Gaussian-splatting inputs/outputs uploaded on the project's data page.

    `points3d` / `cameras` are COLMAP points3D.txt / cameras.txt used (with
    the project's images.txt camera file and images) to train splats in the
    viewer; `trained_ply` is an already-trained Gaussian .ply shown directly.
    """
    KIND_CHOICES = [
        ("points3d", "COLMAP points3D.txt"),
        ("cameras", "COLMAP cameras.txt"),
        ("trained_ply", "Trained Gaussian .ply"),
    ]

    project = models.ForeignKey(Project, on_delete=models.CASCADE)
    kind = models.CharField(max_length=20, choices=KIND_CHOICES)
    file = models.FileField(upload_to="gaussian_files/")
    original_name = models.CharField(max_length=255, blank=True)
    date = models.DateField()
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.project.project_name} - {self.kind} - {self.date}"


class ProjectSchedule(models.Model):
    """The project's construction schedule shown on the Project Dashboard.

    The browser parses the uploaded Excel/CSV/JSON file; `activities` holds
    the parsed rows (id, level, ifcTypes, start, finish, ...) so every user
    sees the same schedule. One schedule per project — uploading replaces it.
    """
    project = models.OneToOneField(Project, on_delete=models.CASCADE, related_name="schedule")
    file_name = models.CharField(max_length=255, blank=True)
    activities = models.JSONField(default=list)
    meta = models.JSONField(default=dict, blank=True)
    uploaded_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    uploaded_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.project.project_name} schedule ({self.file_name})"
