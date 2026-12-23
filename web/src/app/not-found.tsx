import Link from "next/link";
export default function NotFound() {
  return (
    <div className="py-16"><h1 className="text-3xl font-bold">This page doesn&apos;t exist</h1>
      <Link href="/" className="btn btn-solid mt-6">Go to Home</Link></div>
  );
}
