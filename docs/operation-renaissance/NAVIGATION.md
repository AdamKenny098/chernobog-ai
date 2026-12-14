# Mobile navigation

Home, Overseer, Modules and System are primary destinations. Modules groups Personal, Knowledge, Operations and Infrastructure. Typed destination names are saved as a bounded stack of unique entries. Contextual navigation pushes a destination or pops back to its existing position. Android Back returns to the preceding screen. Primary navigation opens a new path from Home, and wide screens move the same destinations to a side rail.

Both existing conversations retain their distinct transports. Leaving a screen stops both audio engines. The activity separately stops them when the app moves out of the foreground. Secure credentials remain in the existing store. The saved navigation state contains destination identifiers and Compose saveable state, while conversation and private payloads remain transient.
