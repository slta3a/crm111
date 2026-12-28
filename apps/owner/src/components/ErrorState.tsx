import { SpinnerButton } from './SpinnerButton';

export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel,
}: {
  title: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center px-6 py-14 text-center"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50">
        <svg
          className="h-6 w-6 text-danger"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M15 9l-6 6M9 9l6 6" />
        </svg>
      </div>
      <h3 className="mt-3 text-sm font-semibold text-danger">{title}</h3>
      {description ? (
        <p className="mt-1 max-w-sm text-xs leading-5 text-muted" dir="ltr">
          {description}
        </p>
      ) : null}
      {onRetry && retryLabel ? (
        <div className="mt-4">
          <SpinnerButton variant="secondary" size="sm" onClick={onRetry}>
            <svg
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <path d="M21 3v6h-6" />
            </svg>
            {retryLabel}
          </SpinnerButton>
        </div>
      ) : null}
    </div>
  );
}
