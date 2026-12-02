import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { requestPersistence } from "./storage";
void requestPersistence();
createRoot(document.getElementById("root")!).render(<App />);
