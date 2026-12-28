// Is the clinic room there, all of it? The shaders of the whole scene are built for the lights in it, and the room
// brings some: when it arrives, and again when it goes out of focus for a round, every shader has to be built anew.
// That takes seconds, so the tools get ready only after both (ToolWarmup.jsx), behind the loading card.

/** The name of what stands in for a piece of the room that is still loading (RoomEnvironment.jsx). */
export const COMING = 'Coming';

/**
 * Does the blurred picture of the room (SoftRoom.jsx) have to be taken? A decoration that arrives late, or another
 * theme, is worth a new one. `s` remembers what was in the last one.
 */
export function needsPicture(room, s) {
  let meshes = 0;
  let colors = 0;
  room.traverse((o) => {
    if (!o.isMesh) return;
    meshes += 1;
    if (o.material.color) colors += o.material.color.getHex();
  });
  // When the game gets simpler on a slow computer some furniture leaves: the picture stays. A new one would make it slower still.
  if (meshes < 3 || meshes < s.count || meshes + colors === s.meshes) {
    room.userData.still = meshes > 2 && !room.getObjectByName(COMING);
    return false;
  }
  s.meshes = meshes + colors;
  s.count = meshes;
  return true;
}

/** From now on the lights stay as they are. `soft`: a round is on, so the room is shown as a blurred picture. */
export function roomIsStill(scene, soft) {
  const room = scene.getObjectByName('Room');
  return !room || (soft ? !!room.userData.still : !room.getObjectByName(COMING));
}
