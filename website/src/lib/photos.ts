/**
 * Real WAV|S photography. Alt text describes what's happening, never guesses names.
 * These are 1600px web copies; swap in full-resolution originals before launch.
 */
import crewCoilingCable from "@/assets/photos/crew-coiling-cable.jpg";
import stageTrussLedEmpty from "@/assets/photos/stage-truss-led-empty.jpg";
import fohCrewLaughing from "@/assets/photos/foh-crew-laughing-wyc24.jpg";
import switcherMultiview from "@/assets/photos/switcher-multiview-wyc24-countdown.jpg";
import crewRoadcaseSmiling from "@/assets/photos/crew-roadcase-smiling.jpg";
import hangingParOnTruss from "@/assets/photos/hanging-par-on-truss.jpg";
import crewGroupOnStage from "@/assets/photos/crew-group-on-stage.jpg";
import crewDuoOnStage from "@/assets/photos/crew-duo-on-stage.jpg";
import propresenterOperator from "@/assets/photos/propresenter-operator-dark.jpg";
import gimbalCameraOperator from "@/assets/photos/gimbal-camera-operator.jpg";
import lightingConsole from "@/assets/photos/lighting-console-cue-list.jpg";
import switcherOperatorOnAir from "@/assets/photos/switcher-operator-on-air.jpg";
import cameraMonitorCloseup from "@/assets/photos/camera-monitor-keys-closeup.jpg";

export const photos = {
  crewCoilingCable: { src: crewCoilingCable, alt: "Crew member coiling cable during load-in" },
  stageTrussLedEmpty: {
    src: stageTrussLedEmpty,
    alt: "Stage with truss towers and white LED bars, lit before doors open",
  },
  fohCrewLaughing: { src: fohCrewLaughing, alt: "Two crew members laughing at the tech table during WYC24" },
  switcherMultiview: {
    src: switcherMultiview,
    alt: "Video switcher in front of a multiview showing the WYC24 countdown",
  },
  crewRoadcaseSmiling: { src: crewRoadcaseSmiling, alt: "Crew member leaning on a road case beside the PA" },
  hangingParOnTruss: { src: hangingParOnTruss, alt: "Hands clamping an LED fixture to truss" },
  crewGroupOnStage: { src: crewGroupOnStage, alt: "The production crew together on stage" },
  crewDuoOnStage: { src: crewDuoOnStage, alt: "Two crew members on stage between truss towers" },
  propresenterOperator: { src: propresenterOperator, alt: "Lyrics operator running slides in the dark" },
  gimbalCameraOperator: { src: gimbalCameraOperator, alt: "Camera operator with a gimbal and wireless video transmitter" },
  lightingConsole: { src: lightingConsole, alt: "Lighting cue list and stage layout on the lighting computer" },
  switcherOperatorOnAir: {
    src: switcherOperatorOnAir,
    alt: "Technical director cutting cameras with the stream on air",
  },
  cameraMonitorCloseup: { src: cameraMonitorCloseup, alt: "Camera monitor framing a keyboard player's hands" },
} as const;
