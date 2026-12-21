import React from "react";
import { AlertTriangle, Inbox, RefreshCw } from "lucide-react";
import { Card } from "../ui/card";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/** Catches unexpected runtime errors inside route subtrees. */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 max-w-xl mx-auto">
          <ErrorState
            title="Something went wrong"
            description={this.state.error?.message || "An unexpected UI error occurred."}
            onRetry={this.handleReset}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

/** Consistent skeleton loading layout for lazy-loaded routes and async panels. */
export function PageLoader() {
  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto" aria-busy="true" aria-label="Loading page">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** Standard empty-state card with optional primary CTA. */
export function EmptyState({ title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <Card className="p-8 text-center flex flex-col items-center justify-center gap-3 border-dashed">
      <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
        <Inbox className="w-6 h-6 text-muted-foreground" />
      </div>
      <div className="space-y-1 max-w-md">
        <h3 className="font-semibold text-base">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {actionLabel && onAction && (
        <Button onClick={onAction} size="sm" className="mt-2">
          {actionLabel}
        </Button>
      )}
    </Card>
  );
}

interface ErrorStateProps {
  title?: string;
  description: string;
  onRetry?: () => void;
}

/** Standard retryable error banner/card. */
export function ErrorState({
  title = "Unable to load data",
  description,
  onRetry,
}: ErrorStateProps) {
  return (
    <Card className="p-6 border-destructive/30 bg-destructive/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-destructive/10 flex items-center justify-center flex-shrink-0">
          <AlertTriangle className="w-5 h-5 text-destructive" />
        </div>
        <div>
          <h3 className="font-semibold text-sm">{title}</h3>
          <p className="text-sm text-muted-foreground mt-0.5">{description}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="gap-2 flex-shrink-0">
          <RefreshCw className="w-4 h-4" />
          Try Again
        </Button>
      )}
    </Card>
  );
}
