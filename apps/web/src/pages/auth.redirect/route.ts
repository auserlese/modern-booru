import { redirect, type LoaderFunctionArgs } from "react-router";

/** `/auth/login` and `/auth/register` are the old addresses of `/login` and `/register`: one public URL each, so a search engine lists one page and not two. The query (`?from=`) goes along. */
export function loader({ request }: LoaderFunctionArgs) {
  const { pathname, search } = new URL(request.url);

  return redirect(`${pathname.replace(/^\/auth/, "")}${search}`, 301);
}
