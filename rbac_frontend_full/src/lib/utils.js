import clsx from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function createProjectSlug(project) {
  if (!project) return "";

  const rawValue =
    project.slug ||
    project.project_slug ||
    project.projectSlug ||
    project.name ||
    project.project_name ||
    project.title ||
    "";

  if (typeof rawValue === "string" && rawValue.trim()) {
    return rawValue
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
  }

  const numericId = project.id ?? project.project_id ?? project.pk;
  return numericId ? String(numericId) : "";
}

export function getProjectIdFromSlug(projectSlug) {
  if (!projectSlug) return null;

  const slug = String(projectSlug).trim();
  if (/^\d+$/.test(slug)) {
    return Number(slug);
  }

  const parts = slug.split("-").filter(Boolean);
  const lastPart = parts[parts.length - 1];

  return /^\d+$/.test(lastPart) ? Number(lastPart) : null;
}
