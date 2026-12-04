/**
 * Real motion-capture animation library (MIT-licensed Microsoft Rocketbox + CC0 1.0 Quaternius),
 * staged as compact skeleton-only GLBs under `public/assets/character/matt/mocap/` and retargeted
 * onto Mini Mave's skeleton via `PoseRig.retarget`.
 */
export interface MocapDance {
  id: string;
  label: string;
  /** Path relative to matt asset baseUrl (e.g. "mocap/m_dancing_cool.glb"). */
  file: string;
  /** Optional animation name inside a multi-clip GLB; defaults to first clip. */
  clipName?: string;
  /** Separate rest-pose GLB if the animation GLB isn't in T/A-pose on load. */
  rest?: string;
  /** Rest clip name inside the file (e.g. "A_TPose" for Quaternius). */
  restClip?: string;
  group: "dance" | "gesture" | "core";
  loop: boolean;
  /** Trim long mocap takes cleanly [seconds]. */
  start?: number;
  end?: number;
  inPlace?: boolean;
  rig: "rocketbox_biped" | "quaternius_rigify" | "mixamo";
  moods: string[];
  license: string;
  credit: string;
  enabled: boolean;
}

export const MOCAP_DANCES: MocapDance[] = [
  {
    id: "dance_mocap_cool",
    label: "Smooth street groove (Mocap)",
    file: "mocap/m_dancing_cool.glb",
    rest: "mocap/rocketbox_rest.glb",
    group: "dance",
    loop: true,
    start: 0.4,
    end: 12.4,
    inPlace: true,
    rig: "rocketbox_biped",
    moods: ["happy", "calm", "playful"],
    license: "MIT",
    credit: "Microsoft Rocketbox (`m_dancing_cool`, MIT License, Copyright (c) 2020 Microsoft).",
    enabled: true,
  },
  {
    id: "dance_mocap_neutral",
    label: "Relaxed party step (Mocap)",
    file: "mocap/m_dancing_neutral.glb",
    rest: "mocap/rocketbox_rest.glb",
    group: "dance",
    loop: true,
    inPlace: true,
    rig: "rocketbox_biped",
    moods: ["happy", "meh"],
    license: "MIT",
    credit: "Microsoft Rocketbox via codelove (`m_dancing_neutral`, MIT License, Copyright (c) 2020 Microsoft).",
    enabled: true,
  },
  {
    id: "dance_mocap_silly",
    label: "Playful freestyle dance (Mocap)",
    file: "mocap/m_dancing_silly.glb",
    rest: "mocap/rocketbox_rest.glb",
    group: "dance",
    loop: true,
    start: 0.3,
    end: 11.5,
    inPlace: true,
    rig: "rocketbox_biped",
    moods: ["playful", "happy", "goofy"],
    license: "MIT",
    credit: "Microsoft Rocketbox (`m_dancing_silly`, MIT License, Copyright (c) 2020 Microsoft).",
    enabled: true,
  },
  {
    id: "dance_mocap_freestyle",
    label: "Upbeat studio dance (CC0 Mocap)",
    file: "mocap/quaternius_cc0.glb",
    clipName: "Dance_Loop",
    restClip: "A_TPose",
    group: "dance",
    loop: true,
    inPlace: true,
    rig: "quaternius_rigify",
    moods: ["happy", "excited", "playful"],
    license: "CC0-1.0",
    credit: "Quaternius Universal Animation Library (`Dance_Loop`, CC0 1.0 Public Domain).",
    enabled: true,
  },
  {
    id: "mocap_cheer",
    label: "Victory cheer (Mocap)",
    file: "mocap/m_cheer_01.glb",
    rest: "mocap/rocketbox_rest.glb",
    group: "gesture",
    loop: false,
    start: 0,
    end: 4.5,
    inPlace: true,
    rig: "rocketbox_biped",
    moods: ["happy", "excited"],
    license: "MIT",
    credit: "Microsoft Rocketbox via codelove (`m_cheer_01`, MIT License, Copyright (c) 2020 Microsoft).",
    enabled: true,
  },
  {
    id: "mocap_clap",
    label: "Natural applause (Mocap)",
    file: "mocap/m_claphands_01.glb",
    rest: "mocap/rocketbox_rest.glb",
    group: "gesture",
    loop: false,
    start: 0,
    end: 4.2,
    inPlace: true,
    rig: "rocketbox_biped",
    moods: ["happy", "caring"],
    license: "MIT",
    credit: "Microsoft Rocketbox via codelove (`m_claphands_01`, MIT License, Copyright (c) 2020 Microsoft).",
    enabled: true,
  },
  {
    id: "mocap_wave",
    label: "Warm natural wave (Mocap)",
    file: "mocap/m_wave_01.glb",
    rest: "mocap/rocketbox_rest.glb",
    group: "gesture",
    loop: false,
    start: 0,
    end: 3.5,
    inPlace: true,
    rig: "rocketbox_biped",
    moods: ["happy", "calm", "caring"],
    license: "MIT",
    credit: "Microsoft Rocketbox via codelove (`m_wave_01`, MIT License, Copyright (c) 2020 Microsoft).",
    enabled: true,
  },
  {
    id: "mocap_talk",
    label: "Conversational talk (Mocap)",
    file: "mocap/m_gestic_talk_neutral_01.glb",
    rest: "mocap/rocketbox_rest.glb",
    group: "gesture",
    loop: true,
    start: 0,
    end: 7.5,
    inPlace: true,
    rig: "rocketbox_biped",
    moods: ["happy", "calm", "caring"],
    license: "MIT",
    credit: "Microsoft Rocketbox via codelove (`m_gestic_talk_neutral_01`, MIT License, Copyright (c) 2020 Microsoft).",
    enabled: true,
  },
  {
    id: "mocap_think",
    label: "Thoughtful ponder (Mocap)",
    file: "mocap/m_gestic_thoughtful_01.glb",
    rest: "mocap/rocketbox_rest.glb",
    group: "gesture",
    loop: false,
    start: 0,
    end: 4.5,
    inPlace: true,
    rig: "rocketbox_biped",
    moods: ["meh", "calm"],
    license: "MIT",
    credit: "Microsoft Rocketbox via codelove (`m_gestic_thoughtful_01`, MIT License, Copyright (c) 2020 Microsoft).",
    enabled: true,
  },
  {
    id: "mocap_sing_talk",
    label: "Lyrical stage talk (CC0 Mocap)",
    file: "mocap/quaternius_cc0.glb",
    clipName: "Idle_Talking_Loop",
    restClip: "A_TPose",
    group: "gesture",
    loop: true,
    inPlace: true,
    rig: "quaternius_rigify",
    moods: ["happy", "calm", "playful"],
    license: "CC0-1.0",
    credit: "Quaternius Universal Animation Library (`Idle_Talking_Loop`, CC0 1.0 Public Domain).",
    enabled: true,
  },
];
