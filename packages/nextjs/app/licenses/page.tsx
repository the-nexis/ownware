import { Library } from "~~/components/ownware/Library";
import { getMetadata } from "~~/utils/scaffold-eth/getMetadata";

export default function Page() {
  return <Library />;
}

export const metadata = getMetadata({
  title: "My licenses",
  description: "View software licenses you own or borrow.",
});
