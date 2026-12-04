# lshare

## Overview

The workspace is a file library. Navigation identifies where the owner is, the main list shows what is there, and the folder panel describes the current location. A recipient sees the shared item and the action their link allows. Both deployments use the same shell and typography.

## Colors

The navigation rail uses ink blue (#14213A). The light workspace uses a cool gray canvas (#F3F5F9), white working surfaces, and blue (#3259D9) for the primary action and links. Amber folders distinguish directories from documents. Active link states pair a label with a green indicator. The dark theme uses the same semantic tokens with lighter text and action colors.

## Typography

The app serves Geist locally with system fallbacks. Page titles carry the largest weight and scale. Filenames come next, followed by access rules, size, and modification date. File sizes and dates use tabular numerals.

## Layout

On wide screens the file list sits beside a narrower folder panel. Search and view controls belong to the list. Upload and request actions belong to the page. As space narrows, the panel follows the directory, and the rail becomes a keyboard-accessible drawer. Account and administration group related controls by task.

## Components

The grid distinguishes file types with an icon, a tinted preview area, and an extension when available. Each expanded file link shows its audience, status, recipient address, and management action. The link directory supports filename or alias search and status filtering. An upload stays in its destination folder and shows progress and available recovery actions inline.
