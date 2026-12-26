import { Publisher } from "~~/components/ownware/Publisher";
import { getMetadata } from "~~/utils/scaffold-eth/getMetadata";

export default function Page() {
  return <Publisher />;
}

export const metadata = getMetadata({
  title: "Publish software",
  description: "Register immutable software licensing terms with Ownware.",
});
