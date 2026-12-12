# lshare

## Overview

The home folder offers two tasks. Owners can add a file and share it when the upload finishes, or request files from someone else. Existing files have their own Share action. A recipient sees the shared item and the action their link allows. Both deployments use the same shell and typography.

## Colors

The navigation and file list use white surfaces on a cool gray canvas (#F5F7FA). The send panel uses a navy background, the blue folder artwork and a white upload button. File requests use a green icon. Primary actions elsewhere use blue (#3259D9). Amber folders distinguish directories from documents. Active link states pair a label with a green indicator. The dark theme uses the same semantic tokens with lighter text and action colors.

## Typography

The app serves Geist locally with system fallbacks. Page titles carry the largest weight and scale. Filenames come next, followed by access rules, size, and modification date. File sizes and dates use tabular numerals.

## Layout

Files, Shared links and the account shortcut stay in the top navigation at every width. The menu opens from the left and holds folder browsing, account and administrator tools. A single-column library follows the sending and requesting actions. Inside a folder, those actions fit beside its title. Storage and permissions open under Folder details and tools. On wide screens, the account profile sits beside sessions and API tokens. Administration keeps its section links alongside the settings. Both use a single column on phones.

## Components

The grid distinguishes file types with an icon, a tinted preview area, and an extension when available. File rows show type, size, sharing status and a direct download action. Opening a file’s links keeps its folder in place. Manage opens the selected link in a dialog. The link directory distinguishes downloads from file requests and supports filename, address and status filters. The share form leads with the audience and puts optional settings in a disclosure. An upload stays in its destination folder and shows progress and available recovery actions inline.
