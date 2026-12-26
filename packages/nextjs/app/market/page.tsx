import { Marketplace } from "~~/components/ownware/Marketplace";
import { getMetadata } from "~~/utils/scaffold-eth/getMetadata";

export default function Page() {
  return <Marketplace />;
}

export const metadata = getMetadata({
  title: "Resale",
  description: "Browse and purchase software licenses listed for resale.",
});
