// Screens the router below shows; no React here, so JSX is only parsed.
export function Home() {
  return <main>home</main>;
}
export const Settings = () => <main>settings</main>;
export function Profile() {
  return <main>profile</main>;
}
export function Layout() {
  return <div />;
}
export function NotFound() {
  return <main>404</main>;
}
export function Unused() {
  return <main>not routed</main>;
}
