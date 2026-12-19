import { SignupForm } from "./SignupForm";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ metier?: string }> }) {
  const sp = await searchParams;
  return <SignupForm initialMetier={sp.metier ?? "detail"} />;
}
