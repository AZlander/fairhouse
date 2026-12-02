export default function UnknownLinkPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-start justify-center px-6">
      <h1 className="text-2xl font-semibold">Link not recognised</h1>
      <p className="mt-3 text-secondary-text">
        This link does not match any house. Ask the house manager to share
        the link again.
      </p>
      <a href="/" className="mt-6 underline">
        Back to start
      </a>
    </main>
  );
}
