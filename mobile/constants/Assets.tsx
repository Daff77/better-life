import React from "react";
import { SvgProps } from "react-native-svg";

// Social Auth Icons
import GoogleIconSvg from "../assets/images/google.svg";
import AppleIconSvg from "../assets/images/apple.svg";
import FacebookIconSvg from "../assets/images/fb.svg";

// Navigation & Actions
import HomeNavSvg from "../assets/images/home.svg";
import RankNavSvg from "../assets/images/rank.svg";
import ProgressNavSvg from "../assets/images/progress.svg";
import ProfileNavSvg from "../assets/images/profile.svg";
import BackArrowSvg from "../assets/images/back2.svg";
import LoginArrowSvg from "../assets/images/panah login.svg";
import DropdownArrowSvg from "../assets/images/arrowdown.svg";
import EyeSvg from "../assets/images/eye.svg";

// Nutrition & Meals (lightweight vector SVG)
import CookSvg from "../assets/images/cook.svg";

// Dietary Allergies & Ingredients
import EggAllergySvg from "../assets/images/egg.svg";
import GlutenAllergySvg from "../assets/images/gluten.svg";
import LactoseAllergySvg from "../assets/images/lactose.svg";
import NutsAllergySvg from "../assets/images/nuts.svg";
import SeafoodAllergySvg from "../assets/images/seafood.svg";

// Activity & Utility
import ShoeActivitySvg from "../assets/images/sepatu.svg";
import FireCaloriesSvg from "../assets/images/api.svg";
import ClockSvg from "../assets/images/jam.svg";
import ClockAltSvg from "../assets/images/jam2.svg";
import CommunitySvg from "../assets/images/comm.svg";
import Group290Svg from "../assets/images/Group 290.svg";

// Vector SVG icons for accessible, emoji-free UI elements
import Svg, { Path, Circle, Polyline, Line, Polygon } from "react-native-svg";
import { resolveMealImageKey } from "@/lib/catalogImage";

export interface CustomSvgProps extends SvgProps {
  size?: number;
}

export const SearchIconSvg = ({ size = 20, color, stroke, strokeWidth = 2.2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#56605a"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Circle cx={11} cy={11} r={7.5} />
    <Path d="m21 21-4.35-4.35" />
  </Svg>
);

export const CloseIconSvg = ({ size = 18, color, stroke, strokeWidth = 2.2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#56605a"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M18 6 6 18M6 6l12 12" />
  </Svg>
);

export const CheckIconSvg = ({ size = 18, color, stroke, strokeWidth = 2.4, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#16a34a"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Polyline points="20 6 9 17 4 12" />
  </Svg>
);

export const EditIconSvg = ({ size = 18, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#0e7a52"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    <Path d="m15 5 4 4" />
  </Svg>
);

export const SettingsIconSvg = ({ size = 18, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#0e7a52"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <Circle cx="12" cy="12" r="3" />
  </Svg>
);

export const LogoutIconSvg = ({ size = 18, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#56605a"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <Polyline points="16 17 21 12 16 7" />
    <Line x1="21" y1="12" x2="9" y2="12" />
  </Svg>
);

export const TrashIconSvg = ({ size = 18, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#c8402a"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M3 6h18" />
    <Path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <Path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    <Line x1="10" y1="11" x2="10" y2="17" />
    <Line x1="14" y1="11" x2="14" y2="17" />
  </Svg>
);

export const LightbulbIconSvg = ({ size = 20, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#0b6b47"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
    <Path d="M9 18h6" />
    <Path d="M10 22h4" />
  </Svg>
);

export const TagIconSvg = ({ size = 14, color, stroke, strokeWidth = 2.2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#0b6b47"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" />
    <Circle cx="7" cy="7" r=".75" fill={stroke || color || "#0b6b47"} />
  </Svg>
);

export const FemaleIconSvg = ({ size = 24, color, stroke, strokeWidth = 2.2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#0b6b47"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Circle cx="12" cy="8" r="5" />
    <Path d="M12 13v8" />
    <Path d="M9 17h6" />
  </Svg>
);

export const MaleIconSvg = ({ size = 24, color, stroke, strokeWidth = 2.2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#0b6b47"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Circle cx="10" cy="14" r="5" />
    <Path d="M19 5h-5" />
    <Path d="M19 5v5" />
    <Path d="M19 5l-5.5 5.5" />
  </Svg>
);

export const ChevronRightIconSvg = ({ size = 18, color, stroke, strokeWidth = 2.2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#8a938d"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Polyline points="9 18 15 12 9 6" />
  </Svg>
);

export const ChevronLeftIconSvg = ({ size = 20, color, stroke, strokeWidth = 2.2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#121a16"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Polyline points="15 18 9 12 15 6" />
  </Svg>
);

export const ChevronDownIconSvg = ({ size = 18, color, stroke, strokeWidth = 2.2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#8a938d"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Polyline points="6 9 12 15 18 9" />
  </Svg>
);

export const MinusIconSvg = ({ size = 18, color, stroke, strokeWidth = 2.4, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#121a16"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Line x1="5" y1="12" x2="19" y2="12" />
  </Svg>
);

export const PlusIconSvg = ({ size = 18, color, stroke, strokeWidth = 2.4, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#121a16"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Line x1="12" y1="5" x2="12" y2="19" />
    <Line x1="5" y1="12" x2="19" y2="12" />
  </Svg>
);

export const ZapIconSvg = ({ size = 16, color, stroke, strokeWidth = 2, fill = "none", ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill={fill}
    stroke={stroke || color || "#0e7a52"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
  </Svg>
);

export const BellIconSvg = ({ size = 18, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#475569"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <Path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </Svg>
);

export const UtensilsIconSvg = ({ size = 18, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#ffffff"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M18 2v6a3 3 0 0 1-3 3 3 3 0 0 1-3-3V2" />
    <Path d="M15 2v18" />
    <Path d="M6 2v8a3 3 0 0 0 6 0V2" />
    <Path d="M9 10v10" />
  </Svg>
);

export const BookOpenIconSvg = ({ size = 18, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#12714f"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
    <Path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
  </Svg>
);

export const CalendarIconSvg = ({ size = 16, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#12714f"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M8 2v4M16 2v4" />
    <Path d="M3 10h18" />
    <Path d="M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
  </Svg>
);

export const CrownIconSvg = ({ size = 16, color = "#f59e0b", ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill={color}
    stroke={color}
    strokeWidth={1}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14v2H5v-2z" />
  </Svg>
);

export const BowlIconSvg = ({ size = 20, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#12714f"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M4 11h16a1 1 0 0 1 1 1c0 5-4 9-9 9s-9-4-9-9a1 1 0 0 1 1-1Z" />
    <Path d="M6 8c1-1.5 1-2.5 0-4" />
    <Path d="M12 8c1-1.5 1-2.5 0-4" />
    <Path d="M18 8c1-1.5 1-2.5 0-4" />
  </Svg>
);

export const ChefHatIconSvg = ({ size = 18, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#12714f"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M6 13.8a4.5 4.5 0 1 1 2.2-8.5 5 5 0 0 1 7.6 0A4.5 4.5 0 1 1 18 13.8" />
    <Path d="M6 14h12v4a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-4z" />
    <Path d="M9 17h6" />
  </Svg>
);

export const LeafIconSvg = ({ size = 18, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#12714f"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
    <Path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
  </Svg>
);

export const BarChartIconSvg = ({ size = 18, color, stroke, strokeWidth = 2.2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#12714f"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M18 20V10" />
    <Path d="M12 20V4" />
    <Path d="M6 20v-6" />
  </Svg>
);

export const RefreshIconSvg = ({ size = 16, color, stroke, strokeWidth = 2, ...props }: CustomSvgProps) => (
  <Svg
    width={props.width || size}
    height={props.height || size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke || color || "#0b6b47"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <Path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
    <Polyline points="21 3 21 8 16 8" />
    <Path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
    <Polyline points="3 21 3 16 8 16" />
  </Svg>
);

export const BrandImages = {
  logoPng: require("../assets/images/better-life-symbol.png"),
  wordmarkPng: require("../assets/images/better-life-wordmark.png"),
  onboardingPng: require("../assets/images/get started 1.png"),
};

export const MascotImages = {
  runner: require("../assets/images/mascot/mascot-runner.png"),
  chef: require("../assets/images/mascot/mascot-chef.png"),
  scan: require("../assets/images/mascot/mascot-scan.png"),
  sleep: require("../assets/images/mascot/mascot-sleep.png"),
  map: require("../assets/images/tunas/poses/map.png"),
  shop: require("../assets/images/tunas/poses/shop.png"),
  reach: require("../assets/images/tunas/poses/reach.png"),
  breathe: require("../assets/images/tunas/poses/breathe.png"),
  focus: require("../assets/images/tunas/poses/focus.png"),
  heart: require("../assets/images/tunas/poses/heart.png"),
  carrot: require("../assets/images/tunas/poses/carrot.png"),
  waterSprout: require("../assets/images/tunas/poses/water-sprout.png"),
  wave: require("../assets/images/mascot/mascot-wave.png"),
  water: require("../assets/images/mascot/mascot-water.png"),
  celebrate: require("../assets/images/mascot/mascot-celebrate.png"),
  bowl: require("../assets/images/mascot/mascot-bowl.png"),
  metricEnergy: require("../assets/images/tunas/metrics/energy.png"),
  metricMeals: require("../assets/images/tunas/metrics/meals.png"),
  metricSteps: require("../assets/images/tunas/metrics/steps.png"),
  metricWater: require("../assets/images/tunas/metrics/water.png"),
} as const;

export const MealLogImages = {
  Breakfast: require("../assets/images/meal-photos/breakfast.jpg"),
  Lunch: require("../assets/images/meal-photos/lunch.jpg"),
  Dinner: require("../assets/images/meal-photos/dinner.jpg"),
  Snacks: require("../assets/images/meal-photos/snacks.jpg"),
  Drinks: require("../assets/images/meal-photos/drinks.jpg"),
} as const;

export const MealCategoryIllustrations = {
  Breakfast: require("../assets/images/dashboard-meals/breakfast.png"),
  Lunch: require("../assets/images/dashboard-meals/lunch.png"),
  Dinner: require("../assets/images/dashboard-meals/dinner.png"),
  Snacks: require("../assets/images/dashboard-meals/snacks.png"),
  Drinks: require("../assets/images/dashboard-meals/drinks.jpg"),
} as const;

export const MealIllustrations = {
  ...MealLogImages,
  Snack: MealLogImages.Snacks,
  Drink: MealLogImages.Drinks,
} as const;

export type MealIllustrationKey = keyof typeof MealIllustrations;

export function getMealIllustration(category?: string) {
  return MealIllustrations[resolveMealImageKey(category)];
}

export function getMealLogImage(category?: string) {
  return MealLogImages[resolveMealImageKey(category)];
}

export const AppIcons = {
  // Brand
  LogoSvg: LeafIconSvg,
  Illustration: LeafIconSvg,

  // Social
  Google: GoogleIconSvg,
  Apple: AppleIconSvg,
  Facebook: FacebookIconSvg,

  // Navigation
  Home: HomeNavSvg,
  Rank: RankNavSvg,
  Progress: ProgressNavSvg,
  Profile: ProfileNavSvg,
  Back: BackArrowSvg,
  LoginArrow: LoginArrowSvg,
  Dropdown: DropdownArrowSvg,
  Eye: EyeSvg,

  // Meals (clean vector icons instead of multi-MB base64 raster SVGs)
  Breakfast: BowlIconSvg,
  Lunch: UtensilsIconSvg,
  Dinner: ChefHatIconSvg,
  Snacks: LeafIconSvg,
  Drinks: BowlIconSvg,
  Cook: CookSvg,

  // Allergies & Food Groups
  Egg: EggAllergySvg,
  Gluten: GlutenAllergySvg,
  Lactose: LactoseAllergySvg,
  Nuts: NutsAllergySvg,
  Seafood: SeafoodAllergySvg,

  // Activity & Utility
  Shoe: ShoeActivitySvg,
  Fire: FireCaloriesSvg,
  Clock: ClockSvg,
  ClockAlt: ClockAltSvg,
  Community: CommunitySvg,
  Group290: Group290Svg,
  Search: SearchIconSvg,

  // Vector UI Icons (Emoji & Slop Free)
  Close: CloseIconSvg,
  Check: CheckIconSvg,
  Edit: EditIconSvg,
  Settings: SettingsIconSvg,
  Logout: LogoutIconSvg,
  Trash: TrashIconSvg,
  Lightbulb: LightbulbIconSvg,
  Tag: TagIconSvg,
  Female: FemaleIconSvg,
  Male: MaleIconSvg,
  ChevronRight: ChevronRightIconSvg,
  ChevronLeft: ChevronLeftIconSvg,
  ChevronDown: ChevronDownIconSvg,
  Minus: MinusIconSvg,
  Plus: PlusIconSvg,
  Zap: ZapIconSvg,
  Refresh: RefreshIconSvg,
  Bell: BellIconSvg,
  Utensils: UtensilsIconSvg,
  BookOpen: BookOpenIconSvg,
  Calendar: CalendarIconSvg,
  Crown: CrownIconSvg,
  Bowl: BowlIconSvg,
  ChefHat: ChefHatIconSvg,
  Leaf: LeafIconSvg,
  BarChart: BarChartIconSvg,
};

export type AppIconName = keyof typeof AppIcons;

export interface IconRendererProps extends SvgProps {
  name: AppIconName;
  size?: number;
}

export const IconRenderer: React.FC<IconRendererProps> = ({
  name,
  size = 24,
  width,
  height,
  ...props
}) => {
  const SvgComponent = AppIcons[name];
  if (!SvgComponent) return null;

  return (
    <SvgComponent
      width={width || size}
      height={height || size}
      {...props}
    />
  );
};
