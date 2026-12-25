import { EndCard } from "../components/EndCard";
import type { SceneProps } from "./types";

/** THE CALL – Logo mit Gold, Claim, Einladung */
export const Scene6Call: React.FC<SceneProps> = () => <EndCard claimAt={1.9} ctaAt={5} cta="WERDE TEIL VON ERLEN." button="Jetzt bewerben" />;
