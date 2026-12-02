import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { isUnlocked } from "@/lib/gate.functions";

// Gate = shared password session (httpOnly cookie), checked client-side via server fn.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { unlocked } = await isUnlocked();
    if (!unlocked) throw redirect({ to: "/unlock" });
  },
  component: () => <Outlet />,
});
