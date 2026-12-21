import { useState } from "react";
import { useTheme } from "next-themes";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  User,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Moon,
  Sun,
} from "lucide-react";
import { z } from "zod";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Logo } from "./Logo";
import { toast } from "sonner";

import { apiRequest } from "../lib/api";
import { toggleThemeWithShutter } from "../lib/themeTransition";

type AuthMode = "login" | "signup" | "forgot" | "reset" | "verify";

const loginSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(4, "Password must be at least 4 characters"),
});

const signupSchema = z
  .object({
    name: z.string().min(2, "Full name must be at least 2 characters"),
    email: z.string().email("Please enter a valid email address"),
    password: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

const resetSchema = z
  .object({
    code: z.string().min(4, "Enter the 6-digit verification code"),
    newPassword: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

interface LoginProps {
  onLogin: (email: string, password: string) => Promise<void> | void;
  onSignup?: (name: string, email: string, password: string) => Promise<void> | void;
  onVerifyEmail?: (token?: string) => Promise<void> | void;
  onBackHome?: () => void;
  initialMode?: AuthMode;
  pendingEmail?: string;
}

export function Login({
  onLogin,
  onSignup,
  onVerifyEmail,
  onBackHome,
  initialMode = "login",
  pendingEmail = "",
}: LoginProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const isDark = (resolvedTheme ?? theme) !== "light";
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(pendingEmail);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const clearErrors = () => setErrors({});

  const switchMode = (nextMode: AuthMode) => {
    clearErrors();
    setMode(nextMode);
  };

  const mapZodErrors = (err: z.ZodError) => {
    const fieldErrors: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    setErrors(fieldErrors);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      mapZodErrors(parsed.error);
      return;
    }
    setIsLoading(true);
    try {
      await onLogin(parsed.data.email, parsed.data.password);
    } catch (err) {
      const msg = (err as Error).message || "Invalid email or password";
      setErrors({ password: msg });
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();
    const parsed = signupSchema.safeParse({ name, email, password, confirmPassword });
    if (!parsed.success) {
      mapZodErrors(parsed.error);
      return;
    }
    setIsLoading(true);
    try {
      if (onSignup) {
        await onSignup(parsed.data.name, parsed.data.email, parsed.data.password);
      } else {
        setMode("verify");
      }
      toast.success("Account created! Check Mailpit (port 8025) for your verification code.");
    } catch (err) {
      const msg = (err as Error).message || "Unable to create account";
      setErrors({ email: msg });
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();
    const parsed = z.string().email("Please enter a valid email address").safeParse(email);
    if (!parsed.success) {
      setErrors({ email: parsed.error.issues[0]?.message ?? "Invalid email" });
      return;
    }
    setIsLoading(true);
    try {
      await apiRequest("/api/v1/auth/forgot-password", {
        method: "POST",
        body: { email: parsed.data },
        skipAuthRetry: true,
      });
      toast.info(`Reset code sent to ${email} (check Mailpit on http://localhost:8025)`);
      setMode("reset");
    } catch (err) {
      toast.error((err as Error).message || "Failed to send reset code");
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();
    const parsed = resetSchema.safeParse({
      code: resetCode,
      newPassword: password,
      confirmPassword,
    });
    if (!parsed.success) {
      mapZodErrors(parsed.error);
      return;
    }
    setIsLoading(true);
    try {
      await apiRequest("/api/v1/auth/reset-password", {
        method: "POST",
        body: { token: parsed.data.code, newPassword: parsed.data.newPassword },
        skipAuthRetry: true,
      });
      toast.success("Password updated! You can now sign in.");
      setPassword("");
      setConfirmPassword("");
      setResetCode("");
      setMode("login");
    } catch (err) {
      const msg = (err as Error).message || "Invalid or expired reset code";
      setErrors({ code: msg });
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyComplete = async () => {
    setIsLoading(true);
    try {
      if (onVerifyEmail) {
        await onVerifyEmail(verifyCode.trim() || undefined);
      } else {
        await onLogin(email || "founder@foundersintel.com", password || "verified");
      }
      toast.success("Email verified successfully!");
    } catch (err) {
      toast.error((err as Error).message || "Invalid verification code");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full bg-background flex items-center justify-center p-4">
      <button
        type="button"
        onClick={() => toggleThemeWithShutter(isDark ? "light" : "dark", setTheme)}
        aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
        className="fixed top-4 right-4 z-20 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {isDark ? <Sun className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" /> : <Moon className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />}
      </button>

      {/* Auth Card */}
      <div className="w-full max-w-md animate-in">
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          {/* Header */}
          <div className="p-8 pb-6 text-center border-b border-border">
            <div className="flex justify-center mb-4">
              {onBackHome ? (
                <button
                  type="button"
                  onClick={onBackHome}
                  className="focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                  aria-label="Back to FoundersIntel home"
                >
                  <Logo size="lg" showText={false} />
                </button>
              ) : (
                <Logo size="lg" showText={false} />
              )}
            </div>
            <h1 className="text-2xl font-medium tracking-[-0.02em] mb-2 text-foreground">
              {mode === "login" && "Sign in to FoundersIntel"}
              {mode === "signup" && "Create your FoundersIntel account"}
              {mode === "forgot" && "Reset your password"}
              {mode === "reset" && "Set a new password"}
              {mode === "verify" && "Verify your email"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {mode === "login" && "Intelligence platform for early-stage startups"}
              {mode === "signup" && "Start tracking metrics, funding, and execution in minutes"}
              {mode === "forgot" && "Enter your account email to receive a reset code"}
              {mode === "reset" && "Enter the code sent to your inbox and choose a new password"}
              {mode === "verify" && `We sent a verification link to ${email || "your inbox"}`}
            </p>
          </div>

          {mode === "login" && (
            <form onSubmit={handleLoginSubmit} className="p-8 space-y-5" noValidate>
              <div className="space-y-2">
                <Label htmlFor="email" className="text-sm font-medium">
                  Email Address
                </Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="founder@startup.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={!!errors.email}
                    className="pl-10 bg-background/50 border-border/50 focus:border-primary/50"
                  />
                </div>
                {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="password" className="text-sm font-medium">
                  Password
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={!!errors.password}
                    className="pl-10 pr-10 bg-background/50 border-border/50 focus:border-primary/50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
              </div>

              <div className="flex items-center justify-between text-sm">
                <label className="flex items-center gap-2 cursor-pointer group">
                  <input
                    type="checkbox"
                    className="w-4 h-4 rounded border-border/50 text-primary focus:ring-primary/20"
                  />
                  <span className="text-muted-foreground group-hover:text-foreground transition-colors">
                    Remember me
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => switchMode("forgot")}
                  className="text-primary hover:text-primary/80 transition-colors"
                >
                  Forgot password?
                </button>
              </div>

              <Button
                type="submit"
                className="w-full h-10 rounded-[8px] bg-primary text-primary-foreground hover:opacity-90 font-medium transition-opacity"
                disabled={isLoading}
              >
                {isLoading ? "Signing in..." : "Sign In"}
              </Button>

              <div className="mt-4 p-4 bg-primary/5 border border-primary/10 rounded-lg">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    <KeyRound className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" strokeWidth={1.6} />
                    <div className="text-xs text-muted-foreground space-y-1">
                      <p className="font-medium text-foreground">Demo Access</p>
                      <p>
                        Email: <span className="text-foreground">demo@foundersintel.com</span>
                      </p>
                      <p>
                        Password: <span className="text-foreground">demo123</span>
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      clearErrors();
                      setEmail("demo@foundersintel.com");
                      setPassword("demo123");
                    }}
                    className="h-7 px-3 rounded-md text-xs shrink-0"
                  >
                    Use
                  </Button>
                </div>
              </div>
            </form>
          )}

          {mode === "signup" && (
            <form onSubmit={handleSignupSubmit} className="p-8 space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="signup-name">Full Name</Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="signup-name"
                    placeholder="Jane Doe"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="pl-10 bg-background/50"
                  />
                </div>
                {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="signup-email">Work Email</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="signup-email"
                    type="email"
                    placeholder="founder@startup.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10 bg-background/50"
                  />
                </div>
                {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="signup-password">Password</Label>
                <Input
                  id="signup-password"
                  type="password"
                  placeholder="Minimum 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="bg-background/50"
                />
                {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="signup-confirm">Confirm Password</Label>
                <Input
                  id="signup-confirm"
                  type="password"
                  placeholder="Repeat password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="bg-background/50"
                />
                {errors.confirmPassword && (
                  <p className="text-xs text-destructive">{errors.confirmPassword}</p>
                )}
              </div>

              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? "Creating account..." : "Create Account"}
              </Button>
            </form>
          )}

          {mode === "forgot" && (
            <form onSubmit={handleForgotSubmit} className="p-8 space-y-5" noValidate>
              <div className="space-y-2">
                <Label htmlFor="forgot-email">Email Address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="forgot-email"
                    type="email"
                    placeholder="founder@startup.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10 bg-background/50"
                  />
                </div>
                {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
              </div>
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? "Sending reset code..." : "Send Reset Code"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="w-full gap-2"
                onClick={() => switchMode("login")}
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Sign In
              </Button>
            </form>
          )}

          {mode === "reset" && (
            <form onSubmit={handleResetSubmit} className="p-8 space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="reset-code">Verification Code</Label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="reset-code"
                    placeholder="123456"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    className="pl-10 bg-background/50"
                  />
                </div>
                {errors.code && <p className="text-xs text-destructive">{errors.code}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reset-password">New Password</Label>
                <Input
                  id="reset-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="bg-background/50"
                />
                {errors.newPassword && (
                  <p className="text-xs text-destructive">{errors.newPassword}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reset-confirm">Confirm New Password</Label>
                <Input
                  id="reset-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="bg-background/50"
                />
                {errors.confirmPassword && (
                  <p className="text-xs text-destructive">{errors.confirmPassword}</p>
                )}
              </div>
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? "Updating..." : "Update Password"}
              </Button>
            </form>
          )}

          {mode === "verify" && (
            <div className="p-8 space-y-5 text-center">
              <div className="w-14 h-14 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <p className="text-sm text-muted-foreground">
                Enter the verification code sent to your inbox (Mailpit: http://localhost:8025), or continue to workspace setup.
              </p>
              <Input
                placeholder="Verification code (optional in local dev)"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                className="bg-background/50"
              />
              <Button onClick={handleVerifyComplete} className="w-full" disabled={isLoading}>
                {isLoading ? "Verifying..." : "Verify Email & Continue"}
              </Button>
            </div>
          )}

          {/* Footer switch */}
          {(mode === "login" || mode === "signup") && (
            <div className="p-6 pt-0 text-center text-xs text-muted-foreground">
              {mode === "login" ? (
                <>
                  Don&apos;t have an account?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("signup")}
                    className="text-primary hover:text-primary/80 transition-colors font-medium"
                  >
                    Create Account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="text-primary hover:text-primary/80 transition-colors font-medium"
                  >
                    Sign In
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <p className="text-center text-xs text-muted-foreground mt-6">
          By signing in, you agree to our Terms of Service and Privacy Policy
        </p>
      </div>
    </div>
  );
}
