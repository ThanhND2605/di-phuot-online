export { poiSegmentId, nearestPoiOn, upcomingPoiOn } from './poi/network.ts';
export { upcomingPoi } from './poi/upcoming.ts';
export { clamp } from './math/clamp.ts';
export { POI_KINDS, PoiSchema, PoiFileSchema, parsePoiFile } from './poi/schema.ts';
export type { PoiKind, Poi, PoiFile } from './poi/schema.ts';
export {
  nearestPoi,
  stopAt,
  nextStop,
  buyMeal,
  stayOvernight,
  restBreak,
  fastTravel,
} from './poi/logic.ts';
export type { AlongRoute, MealItem, FastTravelResult } from './poi/logic.ts';
export { EARTH_RADIUS_M, createLocalProjection, haversineDistance } from './geo/projection.ts';
export type { LatLon, Vec2 } from './geo/projection.ts';
export {
  cumulativeDistances,
  polylineLength,
  projectOntoPolyline,
  smoothByDistance,
} from './geo/polyline.ts';
export { simplifyDouglasPeucker } from './geo/simplify.ts';
export {
  STOP_KINDS,
  RoutePointSchema,
  RouteSchema,
  RouteStopSchema,
  parseRoute,
} from './route/schema.ts';
export type { Route, RoutePoint, RouteStop, StopKind } from './route/schema.ts';
export {
  TERRAIN_TILE_SIZE_M,
  TERRAIN_GRID_SIZE,
  TERRAIN_GRID_STEP_M,
  TERRAIN_BLOCK_TILES,
  tileKey,
  tileCoordAt,
  tileOrigin,
  tileGridPoint,
  corridorTiles,
  heightToDm,
  dmToHeight,
  sampleTileHeightM,
  blockCoordOf,
  blockKey,
  tilesWithinRadius,
} from './terrain/tiles.ts';
export type { TileCoord, TerrainTile } from './terrain/tiles.ts';
export {
  TERRAIN_PACK_MAGIC,
  TERRAIN_PACK_VERSION,
  encodeTerrainPack,
  decodeTerrainPack,
} from './terrain/pack.ts';
export { parseTerrainIndex } from './terrain/index-schema.ts';
export type { TerrainIndex } from './terrain/index-schema.ts';
export {
  ROUTE_CHUNK_LENGTH_M,
  sampleRouteAt,
  chunkCount,
  chunkRange,
  chunksInRange,
} from './world/route-sampling.ts';
export type { RoutePointLike, RouteSample } from './world/route-sampling.ts';
export {
  ROUTE_FRAME_WINDOW_M,
  routeFrameAt,
  directedSampleAt,
  sampleAlongDirection,
} from './world/route-frame.ts';
export type { RouteFrame } from './world/route-frame.ts';
export { buildRoadRibbon } from './world/road-ribbon.ts';
export type { MeshData } from './world/road-ribbon.ts';
export { buildTerrainTileMesh } from './world/terrain-mesh.ts';
export type { NetworkRoadCarveOptions, RoadCarveOptions } from './world/terrain-mesh.ts';
export { createTerrainCarver } from './world/terrain-carve.ts';
export {
  createGroundSampler,
  TERRAIN_CARVE,
  RIDE_ROAD_HALF_WIDTH_M,
} from './terrain/ground-sampler.ts';
export { buildRefinedTerrainTileMesh, ROAD_PROXIMITY_REACH_M } from './world/terrain-refine.ts';
export type { RefineOptions, TerrainMeshData } from './world/terrain-refine.ts';
export { stepRide, SPEED_SCALE, MAX_STEP_S } from './ride/motorbike.ts';
export { frameSteps, MAX_FRAME_CATCHUP_S } from './ride/frame-steps.ts';
export type { RideState, RideInput, RideContext, MotorbikeParams } from './ride/motorbike.ts';
export {
  stepNetworkRide,
  UTURN_MAX_SPEED_MPS,
  uTurnRide,
  preferSameSegment,
} from './ride/network-ride.ts';
export type { NetRideState, NetRideContext } from './ride/network-ride.ts';
export { applyRideLimits, shakeSteer, simInputFromRide } from './ride/sim-bridge.ts';
export {
  TIME_SCALE,
  SIM_CONSTANTS,
  DifficultyParamsSchema,
  parseDifficultyParams,
} from './sim/types.ts';
export type {
  Activity,
  PartId,
  FaultId,
  InjuryLevel,
  DifficultyId,
  BikeCondition,
  SimState,
  SimInput,
  DifficultyParams,
  SimEvent,
  RideLimits,
  SimResult,
} from './sim/types.ts';
export {
  advanceClock,
  timeOfDay,
  isNight,
  weekday,
  minutesUntil,
  fuelUsedL,
  applyFuel,
  spend,
  refuel,
  callRescue,
} from './sim/resources.ts';
export { applyBody, eat, rideLimits } from './sim/body.ts';
export {
  crashTier,
  applyCrash,
  INJURY_MAX_STAMINA,
  INJURY_MAX_SPEED_KMH,
  treatInjury,
  healOvernight,
} from './sim/crash.ts';
export type { CrashTier } from './sim/crash.ts';
export {
  nextRandom,
  failureProbability,
  applyWear,
  rollFailures,
  repairWithKit,
  repairAtShop,
} from './sim/bike.ts';
export { stepSim, createInitialState } from './sim/step.ts';
export { ReadinessFrontier } from './world/readiness-frontier.ts';
export {
  packTotals,
  addItem,
  removeItem,
  rentalCondition,
  maintenanceCost,
  effectiveDifficulty,
  finalizePrep,
  useItem,
  hasItem,
} from './prep/logic.ts';
export type {
  ItemId,
  ItemDef,
  Inventory,
  PackLimits,
  BikeOption,
  MaintenancePrices,
  PackTotals,
  AddItemResult,
  FinalizePrepInput,
  FinalizePrepResult,
  UseItemResult,
} from './prep/types.ts';
export { parsePrepChoice, quickStart } from './prep/quick-start.ts';
export type { PrepChoice, QuickStart, QuickStartInput } from './prep/quick-start.ts';
export { EventDefsSchema, parseEventDefs, ForecastSchema, parseForecast } from './events/schema.ts';
export type {
  Trigger,
  Effect,
  Choice,
  EventDef,
  Weather,
  EventState,
  Forecast,
} from './events/schema.ts';
export { seededWeather, forecastWeather } from './events/weather.ts';
export { availableChoices, applyChoice } from './events/apply.ts';
export type { ChoiceLock, AvailableChoice, ApplyChoiceResult } from './events/apply.ts';
export { initEventState, nextEvent } from './events/scheduler.ts';
export {
  PLACES_APART_M,
  ROADSIDE_SNAP_M,
  roadsideEventSpots,
  roadsideSpotAhead,
  roadsideSpotNear,
} from './events/roadside.ts';
export type { RoadPlace, RoadsideEventInput, RoadsideEventSpot } from './events/roadside.ts';
export {
  cutEdgeM,
  GROUND_KINDS,
  GROUND_SIZE,
  groundFrame,
  MEADOW_ROAD_GAP_M,
  onGround,
  parseOpenGroundFile,
} from './events/open-ground.ts';
export type { GroundFrame, GroundKind, OpenGround, OpenGroundFile } from './events/open-ground.ts';
export { closedStretches, isClosed } from './events/closed-stretches.ts';
export type { ClosedStretch } from './events/closed-stretches.ts';
export { roadsideVisitAt, VISIT_MAX_KMH } from './events/visit.ts';
export type { RoadsideVisit, VisitRider } from './events/visit.ts';
export {
  SCENE_PERSON_RADIUS_M,
  SCENE_ROAD_GAP_M,
  SCENE_THINGS,
  createScenePlacer,
  parseRoadsideScenes,
} from './events/roadside-scene.ts';
export { createWideScenePlacer } from './events/wide-scene.ts';
export type {
  PlacedScene,
  RoadsideScene,
  RoadsideSceneInput,
  ScenePerson,
  ScenePlace,
  SceneSmoke,
  SceneThing,
  SceneThingKind,
  WideScene,
} from './events/roadside-scene.ts';
export {
  SCENERY_CELL_M,
  ROAD_CLEAR_M,
  MAX_SPAWNS_PER_TILE,
  placeScenery,
} from './scenery/placement.ts';
export type { SceneryKind, ScenerySpawn, PlacementInput } from './scenery/placement.ts';
export {
  RAIN_DROPS,
  SUN_MAX_ELEVATION_DEG,
  SKY_KEYFRAMES,
  skyAt,
  weatherVisual,
} from './scenery/sky.ts';
export type { SkyKeyframe, SkyState, WeatherVisual } from './scenery/sky.ts';
export { mixSkyLook, overcastLook, SKY_LOOK_KEYS, skyLookAt } from './scenery/sky-look.ts';
export {
  createRoadside,
  PLANT_BAND_M,
  ROADSIDE_CHUNK_M,
  STONE_RADIUS_M,
  stoneText,
} from './scenery/roadside.ts';
export type {
  KmStone,
  PlantKind,
  Roadside,
  RoadsideInput,
  RoadsidePlant,
  RoadsidePost,
  RoadSign,
  StoneText,
} from './scenery/roadside.ts';
export type { SkyLook, SkyLookKey } from './scenery/sky-look.ts';
export { parseWaterFile, WaterFileSchema } from './water/schema.ts';
export type { WaterPoint, River, WaterFile } from './water/schema.ts';
export { createRiverLookup } from './water/river-distance.ts';
export {
  drapeRiver,
  buildWaterRibbon,
  WATER_STEP_M,
  WATER_MIN_DEPTH_M,
  WATER_MAX_DEPTH_M,
  WATER_SMOOTH_SAMPLES,
} from './water/drape.ts';
export type { HeightAt } from './water/drape.ts';
export {
  smoothRoutePoints,
  ROUTE_SMOOTH_MAX_TURN_DEG,
  ROUTE_SMOOTH_MAX_SEGMENT_M,
} from './route/smooth.ts';
export type { RouteSmoothOptions } from './route/smooth.ts';
export { routeHeadingAt } from './world/route-heading.ts';
export {
  PHOTO_RADIUS_M,
  PHOTO_MAX_HEIGHT_M,
  PHOTO_MIN_CLEARANCE_M,
  PHOTO_MOVE_MPS,
  PHOTO_PITCH_MIN_RAD,
  PHOTO_PITCH_MAX_RAD,
  clampPhotoCamera,
  stepPhotoCamera,
} from './photo/camera.ts';
export type { Vec3, PhotoCameraState, PhotoCameraInput, GroundAt } from './photo/camera.ts';
export { PHOTO_LABEL_RADIUS_M, photoLabel } from './photo/label.ts';
export type { PhotoLabel } from './photo/label.ts';
export {
  PhotoSlugSchema,
  PhotoPoseSchema,
  PhotoFilterSchema,
  PhotoFrameSchema,
  PhotoOptionsSchema,
  parsePhotoOptions,
} from './photo/schema.ts';
export type { PhotoPose, PhotoFilter, PhotoFrame, PhotoOptions } from './photo/schema.ts';
export { ALBUM_MAX_PHOTOS, PhotoMetaSchema, addPhoto, removePhoto } from './photo/album.ts';
export type { PhotoMeta } from './photo/album.ts';
export {
  SAVE_VERSION,
  SAVE_MAX_PENDING_EVENTS,
  SAVE_MAX_EVENT_SPOTS,
  SimStateSchema,
  InventorySchema,
  EventStateSchema,
  TripStatsSchema,
  RewardClaimSchema,
  SaveGameSchema,
  parseSave,
  serializeSave,
  normalizeSaveRide,
} from './save/schema.ts';
export type { SaveGame } from './save/schema.ts';
export { saveSeasonId } from './save/season.ts';
export {
  FINISH_TOLERANCE_M,
  initTripStats,
  countNewFaults,
  recordStep,
  markFinished,
  isAtFinish,
  tripSummary,
} from './save/stats.ts';
export type { TripStats, TripSummary } from './save/stats.ts';
export {
  riddenParts,
  journalCoverage,
  tripFalls,
  rideProfile,
  tripDays,
  type RiddenPart,
  type JournalCoverage,
  type TripFalls,
  type RideProfilePoint,
  type ElevationAt,
  type TripClocks,
} from './save/trip-story.ts';
export { recordRide, recordFall } from './save/journal.ts';
export type { FallKind, JournalPlace, TripJournal } from './save/journal.ts';
export {
  finishedTripFrom,
  addFinishedTrip,
  parseFinishedTrips,
  serializeFinishedTrips,
} from './save/finished-trip.ts';
export type { FinishedTrip } from './save/finished-trip.ts';
export {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_MAX_MEMBERS,
  NICKNAME_MAX_LENGTH,
  ROOM_SEED_MAX,
  RoomCodeSchema,
  RoomSchema,
  PresenceMemberSchema,
  normalizeRoomCode,
  generateRoomCode,
  normalizeNickname,
  lobbyMembers,
  checkJoin,
} from './room/room.ts';
export type { Room, PresenceMember, LobbyMember, JoinCheck } from './room/room.ts';
export {
  GROUP_ACTIVITIES,
  SYNC_HEADING_ERROR_RAD,
  SYNC_MIN_INTERVAL_MS,
  SYNC_HEARTBEAT_MS,
  SYNC_DIST_ERROR_M,
  SYNC_LATERAL_ERROR_M,
  SYNC_SPEED_ERROR_MPS,
  SYNC_INTERP_DELAY_MS,
  SYNC_MAX_EXTRAPOLATE_MS,
  SYNC_TRACK_RESET_MS,
  SYNC_BUFFER_SIZE,
  RideSnapshotSchema,
  predictDistM,
  shouldSend,
  pushSample,
  sampleTrack,
} from './group/sync.ts';
export type { GroupActivity, RideSnapshot, RideMotion, TrackSample, Track } from './group/sync.ts';
export { LAG_WARN_M, LAG_CLEAR_M, lagWarnings, networkLagWarnings } from './group/lag.ts';
export type { LagInput, NetLagInput } from './group/lag.ts';
export {
  GROUP_SAVE_VERSION,
  GroupSaveSchema,
  parseGroupSave,
  serializeGroupSave,
} from './group/group-save.ts';
export type { GroupSave } from './group/group-save.ts';
export {
  CHAT_MAX_CHARS,
  CHAT_HISTORY_SIZE,
  CHAT_RATE_LIMIT,
  CHAT_RATE_WINDOW_MS,
  ChatMessageSchema,
  normalizeChatText,
  appendChat,
  canSendChat,
} from './group/chat.ts';
export type { ChatMessage, ChatEntry } from './group/chat.ts';
export {
  GROUP_PHOTO_RADIUS_M,
  GROUP_PHOTO_COUNTDOWN_MS,
  GROUP_PHOTO_COOLDOWN_MS,
  GROUP_PHOTO_POSING_TIMEOUT_MS,
  POSE_REPEAT_MS,
  GroupPhotoSchema,
  PoseSignalSchema,
  groupPhotoJoin,
  countdownSeconds,
  groupPhotoStep,
  groupPhotoPoseLocked,
  groupPhotoReadyCount,
} from './group/group-photo.ts';
export type {
  GroupPhoto,
  PoseSignal,
  GroupPhotoPhase,
  GroupPhotoEvent,
} from './group/group-photo.ts';
export {
  NetworkSegmentSchema,
  JunctionSchema,
  RoadNetworkSchema,
  parseRoadNetwork,
} from './network/schema.ts';
export type { NetworkSegment, Junction, RoadNetwork } from './network/schema.ts';
export {
  advance,
  junctionAhead,
  junctionExits,
  networkDistanceM,
  uTurn,
} from './network/position.ts';
export type {
  Dir,
  NetPos,
  JunctionExit,
  AdvanceResult,
  JunctionAhead,
  ChooseExit,
} from './network/position.ts';

export { NetworkRender } from './world/network-render.ts';
export type { NetworkChunk } from './world/network-render.ts';
export { CENTRE_DASH_PERIOD_M, createRoadCentreline } from './world/road-surface.ts';
export type { RoadCentreline, RoadStation, RoadSurfaceData } from './world/road-surface.ts';
export {
  LocalSchema,
  ActorSchema,
  ShotSchema,
  CutsceneSchema,
  parseCutscene,
} from './cutscene/schema.ts';
export type { Local, Actor, Shot, Cutscene, CutsceneGroupActivity } from './cutscene/schema.ts';
export { cutsceneDurationS, evaluateCutscene, cutsceneProgress } from './cutscene/timeline.ts';
export type { CutsceneState } from './cutscene/timeline.ts';

export {
  initSteerRide,
  stepSteerRide,
  minTurnRadiusM,
  STEER_SHOULDER_M,
  OFFROAD_MAX_M,
  OFFROAD_SPEED_CAP_MPS,
  CRASH_MIN_SPEED_MPS,
  WALL_SLOPE_DEG,
  CLIFF_DROP_M,
  CLIFF_DROP_RUN_M,
  CLIFF_SLOPE_DEG,
  CLIFF_WARN_M,
  cliffAhead,
  rescueToRoad,
} from './ride/steer-ride.ts';
export type { SteerRideState, SteerRideContext } from './ride/steer-ride.ts';
export { RIDE_LANE_M, startRide } from './ride/start.ts';

export { applyCliffRescue } from './sim/rescue.ts';

export { GUARD_SAMPLE_M, GUARD_SCAN_M, GUARD_PAD_M, guardRailSpans } from './world/guard-rails.ts';
export type { GuardSpan } from './world/guard-rails.ts';

export {
  GuardSpanSchema,
  GuardRailFileSchema,
  parseGuardRailFile,
  buildGuardRailSegments,
  createGuardRailLookup,
} from './world/guard-rail-file.ts';
export type { GuardRailFile, GuardRailSegment } from './world/guard-rail-file.ts';

export {
  BIKE_RADIUS_M,
  CORN_MAX_SPEED_MPS,
  isSolidObstacle,
  sweepObstacles,
  insideObstacle,
  obstacleDistanceM,
} from './ride/obstacles.ts';
export type { ObstacleKind, Obstacle } from './ride/obstacles.ts';

export { rideActivity } from './group/activity.ts';

export {
  TripSchema,
  parseTrip,
  validateTrip,
  tripProgressM,
  reachedBusChoice,
  reachedLoopFinish,
} from './trip/trip.ts';
export type { Trip } from './trip/trip.ts';
export { parseStopNamesEn } from './i18n/stop-names.ts';
export { economySchema, maintenanceVndSchema } from './economy/schema.ts';
export {
  PRICE_STEP_VND,
  LODGING_ITEM_ID,
  priceRangeVndSchema,
  rollPriceVnd,
  stopPrices,
} from './economy/stop-price.ts';
export type { PriceRangeVnd, StopPriceKey, StopPrices } from './economy/stop-price.ts';
export { itemsSchema } from './economy/items.ts';
export { bikesSchema } from './economy/bikes.ts';

export {
  PASSPORT_SLUG_MAX_LENGTH,
  PASSPORT_CACHE_VERSION,
  parseStampKey,
  parsePendingStamp,
  parseConfirmedStamp,
  parsePassportCache,
} from './passport/schema.ts';
export type { StampKey, PendingStamp, ConfirmedStamp, PassportCache } from './passport/schema.ts';
export {
  PASSPORT_STOP_RADIUS_M,
  stampKeyId,
  buildPassportCatalog,
  findArrivalStamp,
  addPendingStamp,
  confirmStamps,
  mergePassportCaches,
  countPassport,
} from './passport/logic.ts';
export type { PassportCatalogEntry, PassportNetworkLike } from './passport/logic.ts';
export * from './season/season.ts';

export { placeFlowers, type FlowerPatch } from './scenery/flowers.ts';
export * from './ride/autopilot.ts';
export {
  autopilotSurroundings,
  type AutopilotSurroundings,
  type NearVehicle,
} from './ride/surroundings.ts';
export * from './music/schema.ts';
export * from './music/youtube.ts';
export * from './music/queue.ts';
export * from './music/youtube-search.ts';
export * from './music/youtube-search-handler.ts';
export * from './character/look.ts';
export {
  TANDEM_CONSTANTS,
  bikeShareOf,
  withBikeShare,
  stepPassenger,
  tandemLoadKg,
  tandemMotorbikeParams,
  applyPassengerCrash,
  isStopped,
  canSwap,
  canDismount,
  canBoard,
  suggestSwap,
  servicePayer,
  canUseService,
  splitRental,
} from './tandem/tandem.ts';
export type { TandemRole, BikeShare, StopService } from './tandem/tandem.ts';
export * from './tandem/stranded.ts';

export * from './tandem/protocol.ts';
export { TandemSaveSchema, type TandemSave } from './save/schema.ts';

export {
  POI_BUILDING_MODELS,
  PoiBuildingDefSchema,
  PoiBuildingCatalogSchema,
  BUILDING_ROAD_CLEAR_M,
  BUILDING_GAP_M,
  BUILDING_MAX_SHIFT_M,
  BUILDING_SHIFT_STEP_M,
  placePoiBuildings,
} from './poi/buildings.ts';
export type { PoiBuildingDef, PoiBuildingPlacement } from './poi/buildings.ts';

export { parseQuests } from './quest/schema.ts';
export {
  MAX_ACTIVE_QUESTS,
  questRewardVnd,
  createQuestLog,
  isWithinWindow,
  questOffersAt,
  acceptQuest,
  questCargoTotals,
  hasQuestCargo,
  applyQuestEvent,
  recordQuestCrash,
  abandonQuest,
  questRackLimits,
} from './quest/logic.ts';
export type {
  QuestPlace,
  QuestWindow,
  QuestCargo,
  QuestRiders,
  QuestRackLimits,
  QuestCargoTotals,
  QuestAction,
  QuestStep,
  Quest,
  QuestProgress,
  QuestLog,
  QuestAcceptContext,
  QuestAcceptReason,
  QuestAcceptResult,
  QuestEvent,
  QuestEventContext,
  QuestReward,
  QuestEventResult,
} from './quest/types.ts';

export { parseKeepsakes, KEEPSAKE_KINDS, type Keepsake } from './quest/keepsake.ts';

export { QuestLogSchema, reconcileQuestLog, parseKeepsakeCollection } from './quest/log.ts';

export { questMapMarks, questTalksAt } from './quest/marks.ts';
export { parseQuestPeople, type QuestPerson } from './quest/people.ts';
export {
  STANDING,
  createStandingGround,
  standingSpots,
  type StandingGround,
  type StandingInput,
  type StandingPerson,
  type StandingSpot,
} from './quest/standing.ts';
export { samePlace } from './quest/logic.ts';
export type { QuestMapMark } from './quest/types.ts';

export {
  MAX_BIKE_STICKERS,
  MAX_PRESENCE_KEEPSAKES,
  sanitizeWorn,
  reconcileWorn,
  wearKeepsake,
  takeOffKeepsake,
  autoWearKeepsakes,
} from './quest/wear.ts';

export {
  SoundZoneSchema,
  parseSoundZones,
  zoneWeights,
  worldMix,
  SOUND_EFFECTS,
  soundBus,
  DEFAULT_SOUND_SETTINGS,
  parseSoundSettings,
} from './audio/world-sound.ts';
export type {
  SoundZoneKind,
  SoundZone,
  SoundScene,
  WorldMix,
  SoundEffect,
} from './audio/world-sound.ts';
export {
  HORN_RATE_LIMIT,
  HORN_RATE_WINDOW_MS,
  HORN_FULL_M,
  HORN_RANGE_M,
  HornSignalSchema,
  canHonk,
  hornGainAt,
} from './group/horn.ts';
export type { HornSignal } from './group/horn.ts';

export {
  createRound,
  startRound,
  advanceRound,
  finishRound,
  skipRound,
  gradeScore,
  decideReward,
} from './minigame/session.ts';
export {
  CORN_CONFIG,
  createCorn,
  turnCorn,
  cornScore,
  cornCue,
  cornWindows,
} from './minigame/corn.ts';
export type { CornState, CornTurn, CornWindow, CornCue } from './minigame/corn.ts';
export * from './minigame/patch.ts';
export * from './minigame/weave.ts';
export * from './minigame/throw-con.ts';
export * from './minigame/duo.ts';
export * from './minigame/packing.ts';
export * from './minigame/rhythm.ts';
export * from './minigame/khen.ts';
export * from './minigame/pound-cake.ts';
export * from './minigame/shuttlecock.ts';
export * from './minigame/herd.ts';
export * from './minigame/boat.ts';
export type {
  MiniGameConfig,
  MiniGameGrade,
  RewardClaim,
  RoundOutcome,
  RoundState,
  RoundStep,
} from './minigame/session.ts';

export {
  LIFE_KINDS,
  VEHICLE_KINDS,
  LifeRulesSchema,
  parseLifeRules,
  type LifeKind,
  type VehicleKind,
  type LifeProfile,
  type VehicleProfile,
  type LifeMarket,
  type LifeRules,
} from './life/schema.ts';
export { isMarketDay, lifeDensity, trafficDensity, type LifeScene } from './life/density.ts';
export { LIFE_CHUNK_M, LIFE_ROAD_CLEAR_M } from './life/limits.ts';
export {
  createRoadsideLife,
  isLifeActive,
  type LifeSpawn,
  type HerdSpawn,
  type LifeStall,
  type RoadsideLife,
  type RoadsideLifeInput,
} from './life/placement.ts';
export { besideRoad, lifePoseAt, type LifePose } from './life/pose.ts';
export {
  GREETING_LINES,
  HAIL_AHEAD_M,
  HAIL_BEHIND_M,
  createReactions,
  greetingAt,
  hail,
  isWaving,
  type Greeting,
  type GreetingPool,
  type HailInput,
  type HailPerson,
  type LifePersonKind,
  type ReactionState,
} from './life/reaction.ts';
export { DODGE_NOTICE_S, NO_DODGE, stepDodge, type Dodge, type DodgeInput } from './life/dodge.ts';
export { standUpSpot, type StandingVehicle } from './life/stand-up.ts';
export {
  RIDER_BODY_RADIUS_M,
  vehicleContact,
  type VehicleContact,
  type VehicleContactInput,
} from './life/contact.ts';
export {
  CROSSING_NOTICE_M,
  CROSSING_ROAD_HALF_M,
  createCrossing,
  stepCrossing,
  crossingAnimals,
  crossingBlocks,
  type CrossingState,
  type CrossingInput,
} from './life/crossing.ts';
export {
  TRAFFIC_MAX_VEHICLES,
  TRAFFIC_SPAWN_AHEAD_M,
  TRAFFIC_DESPAWN_M,
  createTraffic,
  haltVehicle,
  moveOverM,
  stepTraffic,
  vehiclePose,
  type Vehicle,
  type VehiclePose,
  type TrafficState,
  type TrafficContext,
} from './life/traffic.ts';
export {
  followVehicle,
  roadAheadM,
  vehicleStance,
  type VehicleStance,
  type VehicleTrack,
} from './life/track.ts';

export { HUD_RESOURCES, createHudShow, stepHudShow } from './hud/show.ts';
export type { HudLevel, HudLevels, HudResource, HudShow, HudShowInput } from './hud/show.ts';
export { roadSign, stripHeights, stripWindow } from './hud/road-ahead.ts';
export type { RoadSignAhead, StripWindow } from './hud/road-ahead.ts';
