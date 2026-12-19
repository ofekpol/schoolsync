import { ChangePasswordForm } from "@/components/auth/ChangePasswordForm";

export default function ChangePasswordPage() {
  return (
    <div className="sg-auth-page">
      <div className="sg-card w-full max-w-sm space-y-6 rounded-2xl p-8">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold">עדכון סיסמה</h1>
          <p className="text-sm text-muted-foreground">
            בחרו סיסמה חדשה כדי להמשיך.
          </p>
        </div>
        <ChangePasswordForm />
      </div>
    </div>
  );
}
