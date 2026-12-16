import { LoginForm } from "./login-form";

export const metadata = { title: "შესვლა — შესყიდვების ასისტენტი" };

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="text-2xl font-bold">შესვლა</h1>
      <p className="mt-2 mb-6 text-sm text-slate-600">
        პაროლი არ გჭირდება: შეიყვანე ელფოსტა და გამოგიგზავნით ერთჯერად ბმულს.
      </p>
      <LoginForm />
    </div>
  );
}
