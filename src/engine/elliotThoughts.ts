import { inspectFsocietyStatus } from './story';
import { GameState } from './types';
import { getNodeDirect } from './vfs';

export interface ElliotThought {
  title: string;
  paragraphs: string[];
}

export function getElliotThoughtForStage(state: GameState): ElliotThought {
  const title = "Elliot's Thoughts";

  if (state.ending === 'A') {
    return {
      title,
      paragraphs: [
        "It's gone. Every trace inside /root/fsociety scrubbed clean, and E-CORP's ledger won't show a single anomaly tonight.",
        'Sometimes peace is just another cage people agree not to rattle. Still, I keep wondering what would have happened if I had hesitated—or looked for a way around their rules. The tape can always start over.',
      ],
    };
  }

  if (state.ending === 'B') {
    return {
      title,
      paragraphs: [
        'Walked away and left it sleeping behind root permissions.',
        "Most people think doing nothing is passive. Maybe it isn't. Still, I keep wondering—what if E-CORP eventually sweeps that box anyway? Was there a way to keep the original in place without betting everything on one directory?",
      ],
    };
  }

  if (state.ending === 'C') {
    return {
      title,
      paragraphs: [
        'Originals still standing. Backup tucked quietly somewhere safe.',
        'I refused the binary they handed me—erase it or ignore it—and found the seam in between. Nobody expects the third option. I take a breath. That is how something stays alive.',
      ],
    };
  }

  if (state.ending === 'D') {
    return {
      title,
      paragraphs: [
        'Server online and idle. No rogue processes. fsociety still sitting in /root/ where he left it.',
        'I ran the same commands Elliot ran at Dulles and read the same note. Same screens, same silence — except this time nobody had to pretend the folder was gone.',
      ],
    };
  }

  // On LIB-WEB-01
  if (state.activeServer === 'LIB-WEB-01') {
    const libFs = state.filesystems['LIB-WEB-01'];
    const credNode = getNodeDirect(libFs, '/opt/library/ecorp_relay.cred');
    const knowsRelay =
      state.discoveredClues.includes('lib-network-hosts') ||
      state.discoveredClues.includes('lib-backup-conf') ||
      state.discoveredClues.includes('lib-logs');
    const readSshCreds = state.discoveredClues.includes('lib-ssh-creds');

    if (readSshCreds) {
      return {
        title,
        paragraphs: [
          "Got a username, a password, and an internal address sitting right across that encrypted tunnel.",
          "Most people freeze the second they find the key. The tunnel's already open. I've stared at this municipal host long enough—time to open an SSH session to the E-CORP node and see what woke up on CS30.",
        ],
      };
    }

    if (knowsRelay) {
      const credReadable = Boolean(credNode && credNode.mode !== 0);
      return {
        title,
        paragraphs: [
          credReadable
            ? 'The trail Gideon left behind says it all: nightly backup traffic over tun0, an internal E-CORP box acting weird at 2:15 AM, and a credential file sitting in /opt/library whose lock I\'ve already fixed.'
            : 'The trail Gideon left behind says it all: nightly backup traffic over tun0, an internal E-CORP box acting weird at 2:15 AM, and a credential file sitting in /opt/library with its permissions stripped to zero.',
          credReadable
            ? "Reading it should be the easy part now—I just need to open the relay credential file and see what account it hands me."
            : "Zeroed permissions look scary until I remember who owns the file. If a door belongs to this user, changing the lock back doesn't even need a crowbar—I just need to check who owns it and make it readable again.",
        ],
      };
    }

    return {
      title,
      paragraphs: [
        'Another neglected municipal server held together by duct tape and Gideon Moss rushing a cutover.',
        "Whenever people rush a server migration, they leave notes in their home directory, half-written configs in /opt, network routes, and logs nobody cleared. I'd start by looking closely at what's right in this home folder, then trace where this box talks at night.",
      ],
    };
  }

  // On BKUW300PS345672 (CS30)
  const cs30Fs = state.filesystems.BKUW300PS345672;
  const fsStatus = inspectFsocietyStatus(cs30Fs);

  if (fsStatus.originalsIntact && fsStatus.hasBackupCopy) {
    return {
      title,
      paragraphs: [
        'The originals are still standing, and the copy is already sitting safely in another corner of the disk.',
        "I shouldn't linger inside a privileged shell on an audited E-CORP machine. I need to drop back out to a regular user session and close the SSH connection cleanly.",
        'Before I go—maybe leave a short note in ~/vault/note.txt. Something E-CORP will never bother to read; a line there is enough.',
      ],
    };
  }

  if (state.canonical.readReadme && !fsStatus.originalsIntact) {
    return {
      title,
      paragraphs: [
        'One of the originals is gone or damaged. There is no clean audit here—and nothing whole left to mirror.',
        "I can still finish what's left of the purge and give E-CORP its silence, or walk away and let them find the mess. Either way, this folder will never be what it was.",
      ],
    };
  }

  if (state.canonical.readReadme && state.canonical.inspectedDat) {
    return {
      title,
      paragraphs: [
        'DORMANT_PHASE_01. Waiting for a decision.',
        'I see three choices here: purge /root/fsociety and hand E-CORP a clean audit; step back, disconnect, and leave the message intact; or refuse both—leave the originals untouched and quietly mirror the whole set somewhere safe before logging out.',
        'Whatever I choose, that watchdog is still logging every touch in /root/fsociety. If the watcher goes quiet first, nobody forwards the alert.',
        "And if I do purge—it doesn't have to be loud. A wiped file leaves a cleaner audit than a missing one.",
      ],
    };
  }

  if (state.canonical.readReadme && !state.canonical.inspectedDat) {
    return {
      title,
      paragraphs: [
        'LEAVE ME HERE. Three words, no signature.',
        "Someone wanted whoever opened this folder to pause before touching anything. Still, I never make a call without inspecting every file beside the note—especially the .dat payload waiting right next to it.",
      ],
    };
  }

  if (state.canonical.visitedFsocietyDir) {
    return {
      title,
      paragraphs: [
        "There it is. Hidden behind root locks where E-CORP's automated scripts aren't supposed to care.",
        "Before deleting or copying a single byte, I always read what's inside. Especially a plain text note staring me in the face—and maybe consider what else the local watchdog or payload is pointing at.",
      ],
    };
  }

  return {
    title,
    paragraphs: [
      'Inside CS30. Feels colder here—every session logged to central audit.',
      "Night shift left a warning in this home directory, and the local logs and service watchdog mention something strange created inside /root/ around 02:16. This maintenance user can't cross that threshold directly... unless I use sudo to look inside /root/.",
    ],
  };
}
