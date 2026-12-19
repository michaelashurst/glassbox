import { Home, Layout, NotFound, Profile, Settings } from "./screens";

declare function createBrowserRouter(routes: unknown[]): unknown;

export const router = createBrowserRouter([
  { path: "/", element: <Home /> },
  {
    path: "/account",
    element: <Layout />,
    children: [
      { index: true, element: <Settings /> },
      { path: "profile", Component: Profile },
    ],
  },
  { path: "/reports", lazy: () => import("./lazy") },
  { path: "*", element: <NotFound /> },
]);
