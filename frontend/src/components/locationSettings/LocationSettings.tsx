import { For, lazy, Loading as LoadingBoundary, onSettled, Show } from "solid-js";
import type { Remote } from "../MoblinParts";
import { Loading } from "../MoblinParts";
import { editById, newUuid, sameId } from "../../data/moblinSettings";
import { removeWhere } from "../../store";
import {
  ButtonRow,
  ErrorText,
  PickerRow,
  PlainRow,
  Section,
  ToggleRow,
  setter,
} from "../sceneEditor/Form";
import type { Stack } from "../sceneEditor/Stack";
import { createLocation, type Location } from "./store";
import {
  desiredAccuracies,
  distanceFilters,
  enumCase,
  enumCaseName,
  newPrivacyRegion,
  type DesiredAccuracy,
  type DistanceFilter,
  type SettingsLocation,
} from "../../data/moblinLocationSettings";
import { SettingsPanel } from "../SettingsPanel";
import { t } from "../../i18n";

const PrivacyRegionMap = lazy(() => import("./PrivacyRegionMap"));

type LocationFormProps = {
  store: Location;
  remote: Remote;
  stack: Stack;
  location: SettingsLocation;
  edit: (change: (location: SettingsLocation) => void) => void;
};

function LocationRoot(props: LocationFormProps) {
  const reset = (split: boolean) => void props.remote.control({ resetLocationData: { split } });
  return (
    <>
      <Section footer={<ErrorText text={props.store.state.error} />}>
        <ToggleRow
          label={t("Enabled")}
          on={props.location.enabled}
          onToggle={setter(props.edit, "enabled")}
        />
      </Section>
      <Section>
        <PickerRow<DesiredAccuracy>
          stack={props.stack}
          label={t("Desired accuracy")}
          items={desiredAccuracies}
          selected={enumCaseName(props.location.desiredAccuracy)}
          disabled={props.remote.readOnly}
          onPick={(accuracy) =>
            props.edit((draft) => {
              draft.desiredAccuracy = enumCase(accuracy);
            })
          }
        />
        <PickerRow<DistanceFilter>
          stack={props.stack}
          label={t("Distance filter")}
          items={distanceFilters}
          selected={enumCaseName(props.location.distanceFilter)}
          disabled={props.remote.readOnly}
          onPick={(distanceFilter) =>
            props.edit((draft) => {
              draft.distanceFilter = enumCase(distanceFilter);
            })
          }
        />
      </Section>
      <Section header={t("Location data")} footer={t("Resets distances, average speed and slope.")}>
        <ToggleRow
          label={t("Reset when going live")}
          on={props.location.resetWhenGoingLive}
          onToggle={setter(props.edit, "resetWhenGoingLive")}
        />
        <ButtonRow
          label={t("Split")}
          disabled={props.remote.readOnly}
          onClick={() => reset(true)}
        />
        <ButtonRow
          label={t("Reset")}
          destructive
          disabled={props.remote.readOnly}
          onClick={() => reset(false)}
        />
      </Section>
      <PrivacyRegions {...props} />
    </>
  );
}

function PrivacyRegions(props: LocationFormProps) {
  const footer = t(
    "Your location will not be shared with any service when within any privacy region.",
  );
  const disabled = () => props.remote.readOnly;
  return (
    <Show
      when={props.remote.secrets}
      fallback={
        <Section header={t("Privacy regions")} footer={footer}>
          <PlainRow>{t("Hidden")}</PlainRow>
        </Section>
      }
    >
      <For each={props.location.privacyRegions} keyed={(region) => region.id}>
        {(region, index) => (
          <Section header={index() === 0 ? t("Privacy regions") : undefined}>
            <LoadingBoundary fallback={<Loading />}>
              <PrivacyRegionMap
                region={region()}
                disabled={disabled()}
                onChange={(area) =>
                  props.edit((draft) => {
                    editById(draft.privacyRegions, region().id, (edited) => {
                      Object.assign(edited, area);
                    });
                  })
                }
              />
            </LoadingBoundary>
            <ButtonRow
              label={t("Delete")}
              destructive
              disabled={disabled()}
              onClick={() =>
                props.edit((draft) => {
                  removeWhere(draft.privacyRegions, (candidate) =>
                    sameId(candidate.id, region().id),
                  );
                })
              }
            />
          </Section>
        )}
      </For>
      <Section
        header={props.location.privacyRegions.length === 0 ? t("Privacy regions") : undefined}
        footer={footer}
      >
        <ButtonRow
          label={t("Create")}
          disabled={disabled() || props.location.privacyRegions.length >= 50}
          onClick={() =>
            props.edit((draft) => {
              draft.privacyRegions.push(newPrivacyRegion(newUuid()));
            })
          }
        />
      </Section>
    </Show>
  );
}

function LocationPage(props: { store: Location; remote: Remote; stack: Stack }) {
  onSettled(() => void props.store.load());
  const form = (): LocationFormProps | undefined => {
    const location = props.store.state.value;
    if (!location) {
      return undefined;
    }
    return {
      store: props.store,
      remote: props.remote,
      stack: props.stack,
      get location() {
        return props.store.state.value ?? location;
      },
      edit: props.store.edit,
    };
  };
  return (
    <Show
      when={form()}
      fallback={
        <Show when={props.store.state.error} fallback={<Loading />}>
          <ErrorText text={props.store.state.error} />
        </Show>
      }
    >
      {(form) => <LocationRoot {...form()} />}
    </Show>
  );
}

export default function LocationSettings(props: { remote: Remote; onBack: () => void }) {
  return (
    <SettingsPanel
      title={t("Location")}
      remote={props.remote}
      onBack={props.onBack}
      create={(request) => createLocation(request, () => props.remote.readOnly)}
      render={(store, stack) => <LocationPage store={store} remote={props.remote} stack={stack} />}
    />
  );
}
