import { TopBar } from "@/components/topbar";
import { SignIn } from "./sign-in";

export const metadata = { title: "Sign in — Moshimo" };

export default function SignInPage() {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home">
        <SignIn />
      </main>
    </div>
  );
}
