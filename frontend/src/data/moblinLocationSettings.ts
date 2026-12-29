import { merged } from "./moblinSettings";
import { t } from "../i18n";

export type DesiredAccuracy = "best" | "nearestTenMeters" | "hundredMeters";

export type DistanceFilter =
  | "none"
  | "oneMeter"
  | "threeMeters"
  | "fiveMeters"
  | "tenMeters"
  | "twentyMeters"
  | "fiftyMeters"
  | "hundredMeters"
  | "twoHundredMeters";

export type EnumCase<Name extends string> = { [name in Name]?: Record<string, never> };

export type SettingsPrivacyRegion = {
  id: string;
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
};

export type SettingsLocation = {
  enabled: boolean;
  privacyRegions: SettingsPrivacyRegion[];
  desiredAccuracy: EnumCase<DesiredAccuracy>;
  distanceFilter: EnumCase<DistanceFilter>;
  resetWhenGoingLive: boolean;
};

export const enumCase = <Name extends string>(name: Name) => ({ [name]: {} }) as EnumCase<Name>;

export const enumCaseName = <Name extends string>(value: EnumCase<Name>) =>
  Object.keys(value)[0] as Name | undefined;

export const defaultLocation = (): SettingsLocation => ({
  enabled: false,
  privacyRegions: [],
  desiredAccuracy: enumCase("best"),
  distanceFilter: enumCase("none"),
  resetWhenGoingLive: false,
});

export const newPrivacyRegion = (id: string): SettingsPrivacyRegion => ({
  id,
  latitude: 0,
  longitude: 0,
  latitudeDelta: 30,
  longitudeDelta: 30,
});

export type RegionBounds = { south: number; west: number; north: number; east: number };

export const privacyRegionBounds = (region: SettingsPrivacyRegion): RegionBounds => ({
  south: region.latitude - region.latitudeDelta / 2,
  west: region.longitude - region.longitudeDelta / 2,
  north: region.latitude + region.latitudeDelta / 2,
  east: region.longitude + region.longitudeDelta / 2,
});

const wrapped = (longitude: number) => ((((longitude + 180) % 360) + 360) % 360) - 180;

export const privacyRegionOf = (bounds: RegionBounds) => {
  const south = Math.max(bounds.south, -90);
  const north = Math.min(bounds.north, 90);
  return {
    latitude: (south + north) / 2,
    longitude: wrapped((bounds.west + bounds.east) / 2),
    latitudeDelta: Math.max(north - south, 0.0001),
    longitudeDelta: Math.min(Math.max(bounds.east - bounds.west, 0.0001), 360),
  };
};

export const normalizeLocation = (raw: Record<string, unknown>): SettingsLocation =>
  merged(defaultLocation(), raw);

const meters = (count: number) =>
  count === 1 ? t("{count} meter", { count }) : t("{count} meters", { count });

export const desiredAccuracies: { id: DesiredAccuracy; name: string }[] = [
  { id: "best", name: t("Best") },
  { id: "nearestTenMeters", name: meters(10) },
  { id: "hundredMeters", name: meters(100) },
];

export const distanceFilters: { id: DistanceFilter; name: string }[] = [
  { id: "none", name: t("None") },
  { id: "oneMeter", name: meters(1) },
  { id: "threeMeters", name: meters(3) },
  { id: "fiveMeters", name: meters(5) },
  { id: "tenMeters", name: meters(10) },
  { id: "twentyMeters", name: meters(20) },
  { id: "fiftyMeters", name: meters(50) },
  { id: "hundredMeters", name: meters(100) },
  { id: "twoHundredMeters", name: meters(200) },
];
