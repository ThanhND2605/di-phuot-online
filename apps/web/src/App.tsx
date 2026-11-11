import { World } from './world/World';

export default function App() {
  return (
    <main className="relative h-full w-full bg-sky-100" data-testid="game-canvas">
      <World />
    </main>
  );
}
