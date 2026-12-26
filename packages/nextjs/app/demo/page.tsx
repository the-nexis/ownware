import { redirect } from "next/navigation";

// Keep old bookmarks useful after retiring the Notes demo.
export default function Demo() {
  redirect("/licenses");
}
