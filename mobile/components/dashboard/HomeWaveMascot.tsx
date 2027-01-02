import React, { useEffect, useState } from "react";
import { Mascot, useTunasMode } from "@/components/ui/Mascot";
import { useActivityIdentity, useActivityStats } from "@/hooks/useActivityQuery";
import { hasPlayedHomeWave, markHomeWavePlayed } from "@/lib/tunasState";
import { formatNumber, useTranslation } from "@/lib/i18n";

interface HomeWaveMascotProps {
  entryCount: number;
}

/**
 * Isolated memoized leaf so live step/water updates never re-render HomeScreen.
 */
export const HomeWaveMascot = React.memo<HomeWaveMascotProps>(({ entryCount }) => {
  const { language, t } = useTranslation();
  const tunasMode = useTunasMode();
  const { account } = useActivityIdentity();
  const activity = useActivityStats();
  const [playWaveEntrance] = useState(() => !hasPlayedHomeWave(account));

  useEffect(() => {
    if (playWaveEntrance) {
      markHomeWavePlayed(account);
    }
  }, [account, playWaveEntrance]);

  if (tunasMode === "off") return null;

  return (
    <Mascot
      pose="wave"
      size={44}
      motion="welcome"
      playEntrance={playWaveEntrance}
      touchFeedback
      bubbleAlign="left"
      bubblePlacement="bottom"
      bubbleText={activity.isSuccess ? t("home.tunasWaveBubble", {
        count: entryCount,
        steps: formatNumber(activity.data?.steps ?? 0, language),
        glasses: activity.data?.waterGlasses ?? 0,
        goal: activity.data?.waterGoal ?? 8,
      }) : undefined}
    />
  );
});

HomeWaveMascot.displayName = "HomeWaveMascot";
