import { AppState } from "react-native";
import { createAudioPlayer } from "expo-audio";

// A short local UI pop. Keep the default platform silent-mode policy.
export function playStreakSound(): void {
  if (AppState.currentState !== "active") return;
  try {
    const player = createAudioPlayer(require("../assets/audio/streak-pop.wav"), {
      keepAudioSessionActive: false,
    });
    const release = () => {
      clearTimeout(timer);
      listener.remove();
      player.remove();
    };
    const timer = setTimeout(release, 650);
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") release();
    });
    player.volume = 0.36;
    player.play();
  } catch {
    // Audio is optional. Never interrupt the visual confirmation.
  }
}
