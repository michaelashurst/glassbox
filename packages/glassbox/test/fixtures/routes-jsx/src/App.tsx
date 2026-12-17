declare function Routes(props: { children?: unknown }): unknown;
declare function Route(props: { path?: string; index?: boolean; element?: unknown; component?: unknown; children?: unknown }): unknown;

export function Home() {
  return <main>home</main>;
}
export function Inbox() {
  return <main>inbox</main>;
}
export function Message() {
  return <main>message</main>;
}
export function About() {
  return <main>about</main>;
}
export function Unused() {
  return <main>not routed</main>;
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/inbox">
        <Route index element={<Inbox />} />
        <Route path=":id" element={<Message />} />
      </Route>
      <Route path="about" component={About} />
    </Routes>
  );
}
