/* Schedule facts from the 16-week plan. Module weeks are in content-1.js and content-2.js. */
window.PLAN = {
  weeks: 16, start: "2026-12-28", hours: 20,
  days: [2.5, 2.5, 2.5, 2.5, 2.5, 4, 3.5], /* Monday to Sunday */
  split: { study: ["Study", 5], build: ["Build", 12], write: ["Design writing", 2], review: ["Review", 1] },
  docs: [["Skill gaps and full plan", "https://claude.ai/artifact/FqxtFE6Q7SLSi9vwyHooHx"]],
  parts: [
    ["p-g474", 7, "NUCLEO-G474RE board", "CAN FD node and bootloader target"],
    ["p-xcvr", 7, "Two CAN FD transceiver boards, 3.3 V logic", "Connect the boards to the bus; they also carry classic CAN"],
    ["p-la", 7, "Logic analyzer", "Debug SPI, UART and CAN timing"],
    ["p-ihm", 7, "ST P-NUCLEO-IHM03 motor kit", "Second CAN FD node in week 7, motor in week 10"],
    ["p-enc", 10, "Encoder that fits the kit’s motor", "The position loop needs one"],
    ["p-scope", 10, "Oscilloscope access", "Check PWM and current waveforms"]],
  work: [
    ["w-own", "Own one design that crosses firmware, electrical and test, and write the decision record"],
    ["w-mentor", "Mentor one engineer, or lead a coding or review standard the team adopts"],
    ["w-root", "Lead a difficult root-cause investigation and present the result"],
    ["w-resume", "Rewrite the resume around results, and start applying to senior robotics roles after Module 5"]]
};
