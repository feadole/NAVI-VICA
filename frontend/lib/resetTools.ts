import { resetCameraCommands } from "./cameraVoice";
import { resetCompanionCommands } from "./companion";
import { resetContactCommands } from "./contactVoice";
import { resetServiceRequests } from "./serviceRequests";
import { resetDirections } from "./directions";
import { resetDistanceCommands } from "./distance";
import { resetGuidanceCommands } from "./guidance";
import { resetMedicineCommands } from "./medicineVoice";
import { resetReader } from "./reading";

// These in-memory requests can outlive a screen remount (including a request
// made just before a tool received focus). Discard them on every identity
// change, without saving any of the contents in navigation history.
export function resetTools() {
  resetServiceRequests();
  resetDirections();
  resetGuidanceCommands();
  resetMedicineCommands();
  resetContactCommands();
  resetCompanionCommands();
  resetCameraCommands();
  resetDistanceCommands();
  resetReader();
}
