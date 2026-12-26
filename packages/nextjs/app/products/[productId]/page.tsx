import { notFound } from "next/navigation";
import { ProductDetail } from "~~/components/ownware/ProductDetail";
import { positiveId } from "~~/utils/ownware/presentation";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ productId: string }>;
  searchParams: Promise<{ license?: string | string[] }>;
}) {
  const id = positiveId((await params).productId);
  if (!id) notFound();
  const { license } = await searchParams;
  return (
    <ProductDetail
      productId={id}
      requestedToken={typeof license === "string" && positiveId(license) ? license : undefined}
    />
  );
}
