import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import AppRoutes from "./routes";
import './index.css';

function App() {
  return (
    <>
      <AppRoutes></AppRoutes>
      <Analytics />
      <SpeedInsights />
    </>
  );
}

export default App;
