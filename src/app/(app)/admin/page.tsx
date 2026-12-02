"use client";

import { Suspense } from "react";
import { AdminSkeleton, AdminView } from "./components/AdminView";

/**
 * Admin. The view reads ?tab= (each admin area is its own view), so it renders inside a
 * Suspense boundary whose fallback is the overview's loading layout.
 */
export default function AdminPage() {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <AdminView />
    </Suspense>
  );
}
