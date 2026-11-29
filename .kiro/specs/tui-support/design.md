# TUI Support Design Document

## Overview

The TUI (Text User Interface) support will extend the existing emir CLI library with interactive terminal capabilities. The design follows the same architectural patterns as the current CLI system, providing a clean API that integrates seamlessly with existing command structures while adding rich interactive components.

The TUI system will be built around ANSI escape sequences for terminal control, event-driven input handling, and a component-based architecture that allows for composable UI elements.

## Architecture

### Core Architecture Principles

1. **Non-blocking Integration**: TUI components integrate with existing CLI without breaking current functionality
2. **Component-based Design**: Reusable UI components that can be composed into complex interfaces
3. **Event-driven Input**: Asynchronous input handling that doesn't block the main thread
4. **Terminal Abstraction**: Abstract terminal capabilities to handle different terminal types gracefully

### High-Level Architecture

```
┌─────────────────┐    ┌─────────────────┐
│   CLI Class     │    │   TUI Class     │
│   (existing)    │    │   (new)         │
└─────────────────┘    └─────────────────┘
         │                       │
         └───────────┬───────────┘
                     │
         ┌─────────────────┐
         │  Application    │
         │  Integration    │
         └─────────────────┘
                     │
         ┌─────────────────┐
         │  Terminal       │
         │  Controller     │
         └─────────────────┘
```

## Components and Interfaces

### 1. TUI Core Classes

#### TUI Class
```typescript
export class TUI {
    name: string;
    version: string;
    description: string;
    components: Component[] = [];
    terminal: TerminalController;
    
    constructor(name: string, version: string, description: string);
    addComponent(component: Component): void;
    start(): Promise<void>;
    stop(): void;
    render(): void;
}
```

#### TerminalController
```typescript
class TerminalController {
    private originalState: TerminalState;
    
    enableRawMode(): void;
    disableRawMode(): void;
    clearScreen(): void;
    moveCursor(x: number, y: number): void;
    hideCursor(): void;
    showCursor(): void;
    getTerminalSize(): { width: number; height: number };
    writeAt(x: number, y: number, text: string): void;
}
```

### 2. Component System

#### Base Component Interface
```typescript
interface Component {
    id: string;
    position: Position;
    size: Size;
    visible: boolean;
    
    render(): string;
    handleInput(input: InputEvent): boolean;
    focus(): void;
    blur(): void;
    update(data?: any): void;
}

interface Position {
    x: number;
    y: number;
}

interface Size {
    width: number;
    height: number;
}
```

#### Specific Components

**Menu Component**
```typescript
export class Menu implements Component {
    items: MenuItem[];
    selectedIndex: number;
    onSelect: (item: MenuItem) => void;
    
    addItem(item: MenuItem): void;
    selectNext(): void;
    selectPrevious(): void;
    executeSelected(): void;
}
```

**Form Component**
```typescript
export class Form implements Component {
    fields: FormField[];
    currentFieldIndex: number;
    onSubmit: (data: FormData) => void;
    
    addField(field: FormField): void;
    validate(): ValidationResult;
    submit(): void;
    nextField(): void;
    previousField(): void;
}
```

**ProgressBar Component**
```typescript
export class ProgressBar implements Component {
    progress: number; // 0-100
    indeterminate: boolean;
    label: string;
    
    setProgress(value: number): void;
    setIndeterminate(state: boolean): void;
    setLabel(text: string): void;
}
```

### 3. Input System

#### InputManager
```typescript
class InputManager {
    private listeners: Map<string, InputListener[]>;
    
    startListening(): void;
    stopListening(): void;
    addListener(event: string, listener: InputListener): void;
    removeListener(event: string, listener: InputListener): void;
    private processInput(data: Buffer): void;
}

interface InputEvent {
    type: 'key' | 'mouse';
    key?: string;
    ctrl?: boolean;
    alt?: boolean;
    shift?: boolean;
    mouse?: MouseEvent;
}
```

### 4. Theme System

#### Theme Interface
```typescript
interface Theme {
    colors: {
        primary: string;
        secondary: string;
        background: string;
        text: string;
        border: string;
        selected: string;
        error: string;
        success: string;
    };
    borders: {
        style: 'single' | 'double' | 'rounded' | 'thick';
        chars: BorderChars;
    };
    spacing: {
        padding: number;
        margin: number;
    };
}
```

## Data Models

### Component State Management
```typescript
interface ComponentState {
    focused: boolean;
    dirty: boolean;
    data: any;
    validation: ValidationState;
}

interface ValidationState {
    valid: boolean;
    errors: string[];
    warnings: string[];
}
```

### Layout System
```typescript
interface Layout {
    type: 'flex' | 'grid' | 'absolute';
    direction?: 'row' | 'column';
    justify?: 'start' | 'center' | 'end' | 'space-between';
    align?: 'start' | 'center' | 'end' | 'stretch';
}
```

## Error Handling

### Terminal Compatibility
- Detect terminal capabilities on startup
- Graceful degradation for unsupported features
- Fallback to basic text output when TUI is not supported
- Clear error messages for terminal-related issues

### Input Validation
- Real-time validation for form components
- Clear error messaging with visual indicators
- Prevention of invalid state transitions
- Graceful handling of unexpected input

### Resource Management
- Proper cleanup of terminal state on exit
- Memory management for component trees
- Event listener cleanup to prevent leaks
- Graceful handling of terminal resize events

## Testing Strategy

### Unit Testing
- Component rendering logic
- Input event processing
- Theme application
- Validation functions
- Terminal control sequences

### Integration Testing
- CLI-TUI integration scenarios
- Component interaction testing
- Theme switching functionality
- Form submission workflows
- Menu navigation flows

### Terminal Testing
- Cross-platform terminal compatibility
- Different terminal emulator support
- Color capability detection
- Resize handling
- Raw mode state management

### Performance Testing
- Rendering performance with many components
- Memory usage during long-running sessions
- Input responsiveness under load
- Screen refresh optimization

## Implementation Considerations

### Terminal Control
- Use ANSI escape sequences for maximum compatibility
- Implement terminal capability detection
- Support both 16-color and 256-color terminals
- Handle terminal resize events gracefully

### Event Loop Integration
- Non-blocking input processing
- Efficient screen updates (only render changed areas)
- Proper cleanup on process termination
- Signal handling for graceful shutdown

### Cross-platform Support
- Windows Command Prompt compatibility
- PowerShell support
- Unix/Linux terminal support
- macOS Terminal.app compatibility

### Performance Optimization
- Virtual rendering for large component trees
- Efficient diff algorithms for screen updates
- Lazy loading of complex components
- Memory pooling for frequent allocations