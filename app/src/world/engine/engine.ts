// El motor de una isla que se ve en pantalla: escucha a quien la mira, corre el reloj y decide qué muestra la cámara. Lo
// que se le puede pedir y lo que avisa está en index.ts.
import type { OptionalPlaceId, PlaceId, PlaceOptions, Rect, WorldLook, WorldState } from "../types.ts";
import { hop, wave, type Person } from "./crowd/person.ts";
import { MAX_FIGURES } from "./day/cast.ts";
import { Day } from "./day/day.ts";
import type { ColumnPlan } from "./day/columns.ts";
import { IslandStage } from "./day-stage.ts";
import type { WorldEngine, WorldEvent, WorldSetup } from "./index.ts";
import { Island } from "./island.ts";
import { loadLogo, type Dress } from "./kit/dress.ts";
import { ACCENT_COLORS, CONFETTI, INK, WHITE } from "./kit/palette.ts";
import { pick } from "./kit/random.ts";
import type { WorldTheme } from "./themes/theme.ts";
import { CameraRig, PACE } from "./view/camera.ts";
import { momentAt, roughMomentAt } from "./view/daylight.ts";
import { listenToHands } from "./view/hands.ts";
import { Labels } from "./view/labels.ts";
import { Picker } from "./view/picking.ts";
import { QUALITY_LEVELS, QualityWatch } from "./view/quality.ts";
import { Screen } from "./view/screen.ts";
import { buildShot, liveShot, LIVE_TURN, openingShot, placeShot, resultsShot, visitShot } from "./view/shots.ts";
import { Tour } from "./view/tour.ts";
