import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const u = await getUser();
  if (u) redirect(u.mustChangePassword ? "/change-password" : "/sales");
  return <LoginForm />;
}
