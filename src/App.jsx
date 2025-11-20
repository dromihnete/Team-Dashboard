import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import {
    getFirestore, collection, query, onSnapshot,
    addDoc, updateDoc, deleteDoc, doc, where,
    serverTimestamp
} from 'firebase/firestore';
import { Calendar, Users, List, Grid, LayoutDashboard, DollarSign, Plus, X, GitCommit, Settings, ChevronLeft, ChevronRight, Edit2, Trash2 } from 'lucide-react';

// --- CONFIGURATION AND SETUP ---
// Global variables provided by the environment (MANDATORY USE)
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

// Initialize Firebase App, Auth, and Firestore
let app, db, auth;
try {
    app = initializeApp(firebaseConfig);
    db = getFirestore(app);
    auth = getAuth(app);
} catch (error) {
    console.error("Firebase initialization failed:", error);
}

// Global MOCK data for assignees (used for multi-assignee task feature)
const MOCK_ASSIGNABLES = [
    { id: 'user-alpha', name: 'Alpha Analyst' },
    { id: 'user-beta', name: 'Beta Builder' },
    { id: 'user-gamma', name: 'Gamma Gearhead' },
    { id: 'user-delta', name: 'Delta Director' },
];

const TASK_STATUSES = ['To Do', 'In Progress', 'Testing', 'Complete'];
const EXPENSE_CATEGORIES = ['Software', 'Travel', 'Marketing', 'Office Supplies', 'Salary', 'Miscellaneous'];
const CRM_STATUSES = ['Lead', 'Prospect', 'Engaged', 'Active Client', 'Lost'];

// Firestore Pathing Utility
const getCollectionPath = (collectionName, userId) => {
    // For collaborative data (Tasks, Expenses, CRM), use the public path
    return `artifacts/${appId}/public/data/${collectionName}`;
};

// Utility function to format date for display
const formatDate = (timestamp) => {
    if (!timestamp) return 'N/A';
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

// Utility function to calculate days difference for Gantt view
const getDaysDifference = (date1, date2) => {
    const d1 = date1.toDate ? date1.toDate() : new Date(date1);
    const d2 = date2.toDate ? date2.toDate() : new Date(date2);
    const diffTime = Math.abs(d2 - d1);
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
};

// --- CORE COMPONENTS ---

// 1. Task Modal for CRUD (Create, Read, Update, Delete)
const TaskModal = ({ task, isOpen, onClose, db, userId, availableAssignees, allTasks }) => {
    const isEditing = !!task;
    const initialTitle = task?.title || '';
    const initialDescription = task?.description || '';
    const initialStatus = task?.status || TASK_STATUSES[0];
    const initialDueDate = task?.dueDate ? (task.dueDate.toDate ? task.dueDate.toDate().toISOString().substring(0, 10) : task.dueDate) : '';
    const initialAssignees = task?.assignees || [];
    const initialCustomFields = task?.customFields || [];

    const [title, setTitle] = useState(initialTitle);
    const [description, setDescription] = useState(initialDescription);
    const [status, setStatus] = useState(initialStatus);
    const [dueDate, setDueDate] = useState(initialDueDate);
    const [assignees, setAssignees] = useState(initialAssignees);
    const [customFields, setCustomFields] = useState(initialCustomFields);
    const [error, setError] = useState('');

    // Reset state when task or isOpen changes
    useEffect(() => {
        if (isOpen) {
            setTitle(initialTitle);
            setDescription(initialDescription);
            setStatus(initialStatus);
            setDueDate(initialDueDate);
            setAssignees(initialAssignees);
            setCustomFields(initialCustomFields);
            setError('');
        }
    }, [isOpen, task]);


    const handleCustomFieldChange = (index, field, value) => {
        const newFields = [...customFields];
        newFields[index] = { ...newFields[index], [field]: value };
        setCustomFields(newFields);
    };

    const handleAddCustomField = () => {
        setCustomFields([...customFields, { key: '', value: '' }]);
    };

    const handleRemoveCustomField = (index) => {
        const newFields = customFields.filter((_, i) => i !== index);
        setCustomFields(newFields);
    };

    const handleAssigneeToggle = (assigneeId) => {
        const selected = availableAssignees.find(a => a.id === assigneeId);
        if (!selected) return;

        setAssignees(prev => {
            if (prev.some(a => a.id === assigneeId)) {
                return prev.filter(a => a.id !== assigneeId);
            } else {
                return [...prev, selected];
            }
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!title.trim()) {
            setError('Task title is required.');
            return;
        }

        const taskData = {
            title: title.trim(),
            description: description.trim(),
            status,
            dueDate: dueDate ? new Date(dueDate) : null,
            assignees,
            customFields: customFields.filter(f => f.key.trim() && f.value.trim()),
            updatedAt: serverTimestamp(),
            // Ensure unique ID for new tasks
            uniqueId: isEditing ? task.uniqueId : Math.random().toString(36).substring(2, 9),
        };

        try {
            if (isEditing) {
                const taskRef = doc(db, getCollectionPath('tasks', userId), task.id);
                await updateDoc(taskRef, taskData);
            } else {
                await addDoc(collection(db, getCollectionPath('tasks', userId)), {
                    ...taskData,
                    createdAt: serverTimestamp(),
                });
            }
            onClose();
        } catch (err) {
            console.error("Error saving task:", err);
            setError('Failed to save task. Check console for details.');
        }
    };

    const handleDelete = async () => {
        if (window.confirm(`Are you sure you want to delete task: "${task.title}"?`)) {
            try {
                const taskRef = doc(db, getCollectionPath('tasks', userId), task.id);
                await deleteDoc(taskRef);
                onClose();
            } catch (err) {
                console.error("Error deleting task:", err);
                setError('Failed to delete task.');
            }
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900 bg-opacity-75 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 transition-all duration-300 transform scale-100">
                <div className="flex justify-between items-start border-b pb-3 mb-4">
                    <h2 className="text-2xl font-bold text-indigo-700">{isEditing ? 'Edit Task' : 'Create New Task'}</h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-800 transition">
                        <X size={24} />
                    </button>
                </div>

                {error && <div className="bg-red-100 text-red-700 p-3 rounded-lg mb-4">{error}</div>}

                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Basic Fields */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Title</label>
                        <input
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500"
                            required
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700">Description</label>
                        <textarea
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            rows="3"
                            className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500"
                        />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700">Status</label>
                            <select
                                value={status}
                                onChange={(e) => setStatus(e.target.value)}
                                className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500"
                            >
                                {TASK_STATUSES.map(s => (
                                    <option key={s} value={s}>{s}</option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700">Due Date</label>
                            <input
                                type="date"
                                value={dueDate}
                                onChange={(e) => setDueDate(e.target.value)}
                                className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500"
                            />
                        </div>
                    </div>

                    {/* Assignees (Multi-Select) */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Assignees ({assignees.length})</label>
                        <div className="flex flex-wrap gap-2 p-2 border border-gray-300 rounded-lg">
                            {availableAssignees.map(a => (
                                <button
                                    key={a.id}
                                    type="button"
                                    onClick={() => handleAssigneeToggle(a.id)}
                                    className={`text-sm font-medium py-1 px-3 rounded-full transition-colors ${assignees.some(assigned => assigned.id === a.id)
                                            ? 'bg-indigo-600 text-white shadow-md'
                                            : 'bg-gray-100 text-gray-700 hover:bg-indigo-100'
                                        }`}
                                >
                                    {a.name}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Custom Fields */}
                    <div className="pt-4 border-t border-gray-200">
                        <div className="flex justify-between items-center mb-2">
                            <h3 className="text-lg font-semibold text-gray-800">Custom Fields</h3>
                            <button
                                type="button"
                                onClick={handleAddCustomField}
                                className="text-indigo-600 hover:text-indigo-800 flex items-center text-sm"
                            >
                                <Plus size={16} className="mr-1" /> Add Field
                            </button>
                        </div>
                        <div className="space-y-3">
                            {customFields.map((field, index) => (
                                <div key={index} className="flex space-x-2 items-center bg-gray-50 p-3 rounded-lg">
                                    <input
                                        type="text"
                                        placeholder="Field Key (e.g., Priority)"
                                        value={field.key}
                                        onChange={(e) => handleCustomFieldChange(index, 'key', e.target.value)}
                                        className="w-1/3 border border-gray-300 rounded-lg p-2 text-sm focus:ring-indigo-500 focus:border-indigo-500"
                                    />
                                    <input
                                        type="text"
                                        placeholder="Value"
                                        value={field.value}
                                        onChange={(e) => handleCustomFieldChange(index, 'value', e.target.value)}
                                        className="w-2/3 border border-gray-300 rounded-lg p-2 text-sm focus:ring-indigo-500 focus:border-indigo-500"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => handleRemoveCustomField(index)}
                                        className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100 transition"
                                    >
                                        <X size={18} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Actions */}
                    <div className="flex justify-between pt-6 border-t mt-6">
                        {isEditing && (
                            <button
                                type="button"
                                onClick={handleDelete}
                                className="flex items-center bg-red-500 text-white py-2 px-4 rounded-lg shadow hover:bg-red-600 transition"
                            >
                                <Trash2 size={18} className="mr-2" /> Delete
                            </button>
                        )}
                        <button
                            type="submit"
                            className="bg-indigo-600 text-white py-2 px-6 rounded-lg shadow-lg hover:bg-indigo-700 transition font-semibold"
                        >
                            {isEditing ? 'Save Changes' : 'Create Task'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

// 2. Task Views (List, Kanban, Gantt)

const TaskListItem = ({ task, onEdit, taskRef }) => {
    const handleStatusChange = async (newStatus) => {
        try {
            await updateDoc(taskRef, { status: newStatus, updatedAt: serverTimestamp() });
        } catch (e) {
            console.error("Error updating status:", e);
        }
    };

    const statusColor = {
        'To Do': 'bg-gray-200 text-gray-800',
        'In Progress': 'bg-blue-100 text-blue-800',
        'Testing': 'bg-yellow-100 text-yellow-800',
        'Complete': 'bg-green-100 text-green-800',
    };

    return (
        <tr className="border-b hover:bg-gray-50 transition duration-150">
            <td className="p-4 text-sm font-medium text-gray-900">{task.title}</td>
            <td className="p-4 text-sm text-gray-600 hidden sm:table-cell">
                {task.assignees?.map(a => a.name).join(', ') || 'Unassigned'}
            </td>
            <td className="p-4 text-sm text-gray-600 hidden md:table-cell">
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${statusColor[task.status]}`}>
                    {task.status}
                </span>
            </td>
            <td className="p-4 text-sm text-gray-600 hidden lg:table-cell">{formatDate(task.dueDate)}</td>
            <td className="p-4 text-sm">
                <select
                    value={task.status}
                    onChange={(e) => handleStatusChange(e.target.value)}
                    className="p-1 border border-gray-300 rounded-lg text-sm focus:ring-indigo-500 focus:border-indigo-500 sm:hidden"
                >
                    {TASK_STATUSES.map(s => (
                        <option key={s} value={s}>{s}</option>
                    ))}
                </select>
                <button
                    onClick={() => onEdit(task)}
                    className="ml-2 text-indigo-600 hover:text-indigo-900 transition p-1 rounded-full hover:bg-indigo-50"
                    title="Edit Task"
                >
                    <Edit2 size={16} />
                </button>
            </td>
        </tr>
    );
};

const ListView = ({ tasks, onEdit, db, userId }) => (
    <div className="overflow-x-auto shadow-md rounded-xl">
        <table className="min-w-full divide-y divide-gray-200 bg-white">
            <thead className="bg-gray-100">
                <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Task</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider hidden sm:table-cell">Assignees</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider hidden md:table-cell">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider hidden lg:table-cell">Due Date</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Actions</th>
                </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
                {tasks.map(task => (
                    <TaskListItem
                        key={task.id}
                        task={task}
                        onEdit={onEdit}
                        taskRef={doc(db, getCollectionPath('tasks', userId), task.id)}
                    />
                ))}
            </tbody>
        </table>
    </div>
);

const KanbanCard = ({ task, onEdit, taskRef }) => {
    const statusColor = {
        'To Do': 'border-gray-300',
        'In Progress': 'border-blue-400',
        'Testing': 'border-yellow-400',
        'Complete': 'border-green-400',
    };

    return (
        <div
            className={`bg-white p-4 rounded-lg shadow-md border-t-4 ${statusColor[task.status]} mb-3 cursor-pointer hover:shadow-lg transition-shadow duration-200`}
            onClick={() => onEdit(task)}
        >
            <h4 className="font-semibold text-sm text-gray-900 mb-1">{task.title}</h4>
            <div className="text-xs text-gray-600 space-y-1">
                <p>Due: {formatDate(task.dueDate)}</p>
                <p>Assignees: {task.assignees?.map(a => a.name[0]).join(', ') || '-'}</p>
                {task.customFields.length > 0 && (
                    <div className="mt-1">
                        {task.customFields.slice(0, 1).map((f, i) => (
                            <span key={i} className="text-xs italic text-indigo-500">{f.key}: {f.value}</span>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

const KanbanColumn = ({ status, tasks, onEdit, onStatusChange, db, userId }) => {
    const handleDrop = async (e) => {
        e.preventDefault();
        const taskId = e.dataTransfer.getData("taskId");
        const taskRef = doc(db, getCollectionPath('tasks', userId), taskId);
        try {
            await updateDoc(taskRef, { status: status, updatedAt: serverTimestamp() });
        } catch (err) {
            console.error("Error updating status on drop:", err);
        }
    };

    const handleDragOver = (e) => e.preventDefault();

    const columnColor = {
        'To Do': 'bg-gray-100',
        'In Progress': 'bg-blue-50',
        'Testing': 'bg-yellow-50',
        'Complete': 'bg-green-50',
    };

    return (
        <div
            className={`flex-shrink-0 w-full sm:w-1/2 md:w-1/3 lg:w-1/4 p-2 ${columnColor[status]} rounded-lg h-full`}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
        >
            <h3 className="font-bold text-center text-lg mb-3 p-2 rounded-lg bg-white shadow-sm text-indigo-700">{status} ({tasks.length})</h3>
            <div className="overflow-y-auto max-h-[70vh] p-2">
                {tasks.map(task => (
                    <div
                        key={task.id}
                        draggable
                        onDragStart={(e) => e.dataTransfer.setData("taskId", task.id)}
                    >
                        <KanbanCard task={task} onEdit={onEdit} taskRef={doc(db, getCollectionPath('tasks', userId), task.id)} />
                    </div>
                ))}
            </div>
        </div>
    );
};

const KanbanView = ({ tasks, onEdit, db, userId }) => {
    const groupedTasks = useMemo(() => {
        return TASK_STATUSES.reduce((acc, status) => {
            acc[status] = tasks.filter(task => task.status === status);
            return acc;
        }, {});
    }, [tasks]);

    return (
        <div className="flex overflow-x-auto p-2 space-x-4 h-full">
            {TASK_STATUSES.map(status => (
                <KanbanColumn
                    key={status}
                    status={status}
                    tasks={groupedTasks[status] || []}
                    onEdit={onEdit}
                    db={db}
                    userId={userId}
                />
            ))}
        </div>
    );
};


const GanttView = ({ tasks, onEdit }) => {
    // 1. Determine the timeline range
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dates = tasks
        .filter(t => t.dueDate)
        .map(t => t.dueDate.toDate ? t.dueDate.toDate() : new Date(t.dueDate));

    if (dates.length === 0) {
        return <div className="p-4 text-center text-gray-500">No tasks with due dates to display.</div>;
    }

    const minDate = new Date(Math.min(...dates));
    const maxDate = new Date(Math.max(...dates));

    // Pad the min/max date range by 7 days for better visualization
    minDate.setDate(minDate.getDate() - 7);
    maxDate.setDate(maxDate.getDate() + 7);

    const totalDays = getDaysDifference(minDate, maxDate);

    // 2. Generate date headers for the timeline
    const timelineHeaders = [];
    let currentDate = new Date(minDate);
    while (currentDate <= maxDate) {
        timelineHeaders.push({
            date: new Date(currentDate),
            day: currentDate.getDate(),
            month: currentDate.toLocaleDateString('en-US', { month: 'short' }),
        });
        currentDate.setDate(currentDate.getDate() + 1);
    }

    const todayIndex = getDaysDifference(minDate, today);

    // 3. Render the view
    return (
        <div className="overflow-x-auto bg-white rounded-xl shadow-lg p-4">
            <h3 className="text-xl font-bold text-indigo-700 mb-4">Task Timeline (Simplified Gantt)</h3>
            <div className="flex flex-col min-w-[1000px]">
                {/* Timeline Header */}
                <div className="flex sticky top-0 bg-white z-10 border-b border-gray-200 shadow-sm">
                    {/* Task Title Column */}
                    <div className="flex-shrink-0 w-64 p-2 font-semibold text-gray-700 border-r border-gray-200">Task Title</div>
                    {/* Date Columns */}
                    <div className="flex flex-grow overflow-hidden">
                        {timelineHeaders.map((header, index) => (
                            <div
                                key={index}
                                className={`flex-shrink-0 w-8 h-12 text-center text-xs p-1 border-r border-gray-100 ${index === todayIndex ? 'bg-indigo-100 font-bold' : 'text-gray-500'}`}
                            >
                                {header.month}
                                <br />
                                {header.day}
                            </div>
                        ))}
                    </div>
                </div>

                {/* Task Rows */}
                {tasks.sort((a, b) => (a.dueDate > b.dueDate ? 1 : -1)).map(task => {
                    const taskDueDate = task.dueDate.toDate ? task.dueDate.toDate() : new Date(task.dueDate);
                    const daysOffset = getDaysDifference(minDate, taskDueDate);
                    const barWidthDays = 3; // Fixed width for simplicity
                    const leftOffset = daysOffset - barWidthDays;

                    const barColor = {
                        'To Do': 'bg-red-400',
                        'In Progress': 'bg-blue-400',
                        'Testing': 'bg-yellow-400',
                        'Complete': 'bg-green-400',
                    }[task.status] || 'bg-gray-400';

                    return (
                        <div key={task.id} className="flex border-b border-gray-100 hover:bg-indigo-50 transition duration-150 group">
                            {/* Task Title */}
                            <div className="flex-shrink-0 w-64 p-2 text-sm text-gray-800 border-r border-gray-200 flex items-center justify-between">
                                <span>{task.title}</span>
                                <button
                                    onClick={() => onEdit(task)}
                                    className="text-indigo-600 hover:text-indigo-900 opacity-0 group-hover:opacity-100 transition-opacity p-1"
                                    title="Edit Task"
                                >
                                    <Edit2 size={16} />
                                </button>
                            </div>
                            {/* Gantt Bar Area */}
                            <div className="flex flex-grow relative h-10 items-center">
                                {/* Task Bar */}
                                <div
                                    style={{
                                        marginLeft: `${leftOffset * 32}px`, // 32px per day (w-8)
                                        width: `${barWidthDays * 32}px`,
                                        position: 'absolute',
                                    }}
                                    className={`h-4 rounded-full ${barColor} shadow-md cursor-pointer hover:scale-[1.05] transition-transform duration-200`}
                                    title={`${task.title} - Due: ${formatDate(task.dueDate)}`}
                                    onClick={() => onEdit(task)}
                                >
                                    {/* Due Date Marker */}
                                    <div className="absolute right-0 top-1/2 transform translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-black ring-2 ring-white" />
                                </div>
                                {/* Today Line */}
                                {todayIndex >= 0 && (
                                    <div
                                        style={{ left: `${todayIndex * 32 + 16}px` }}
                                        className="absolute top-0 bottom-0 w-px bg-red-500 border-l border-dashed border-red-500 pointer-events-none"
                                    >
                                        <span className="absolute -top-6 -left-4 text-xs font-bold text-red-600 bg-white px-1 rounded">TODAY</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};


const TaskManagement = ({ tasks, onEdit, db, userId }) => {
    const [view, setView] = useState('list'); // 'list', 'kanban', 'gantt'

    const renderView = () => {
        switch (view) {
            case 'kanban':
                return <KanbanView tasks={tasks} onEdit={onEdit} db={db} userId={userId} />;
            case 'gantt':
                return <GanttView tasks={tasks} onEdit={onEdit} />;
            case 'list':
            default:
                return <ListView tasks={tasks} onEdit={onEdit} db={db} userId={userId} />;
        }
    };

    return (
        <div className="space-y-4">
            {/* View Selector */}
            <div className="flex items-center justify-between p-2 bg-white rounded-xl shadow">
                <div className="flex space-x-2">
                    <ViewButton icon={List} label="List" currentView={view} targetView="list" onClick={setView} />
                    <ViewButton icon={LayoutDashboard} label="Kanban" currentView={view} targetView="kanban" onClick={setView} />
                    <ViewButton icon={GitCommit} label="Gantt (Simplified)" currentView={view} targetView="gantt" onClick={setView} />
                </div>
                <div className="text-sm font-medium text-gray-600">Total Tasks: {tasks.length}</div>
            </div>

            {/* Task Content */}
            {renderView()}
        </div>
    );
};

// 3. Expense Tracker

const ExpenseModal = ({ expense, isOpen, onClose, db, userId }) => {
    const isEditing = !!expense;
    const [date, setDate] = useState(expense?.date ? (expense.date.toDate ? expense.date.toDate().toISOString().substring(0, 10) : expense.date) : new Date().toISOString().substring(0, 10));
    const [amount, setAmount] = useState(expense?.amount || '');
    const [category, setCategory] = useState(expense?.category || EXPENSE_CATEGORIES[0]);
    const [notes, setNotes] = useState(expense?.notes || '');
    const [error, setError] = useState('');

    useEffect(() => {
        if (isOpen) {
            setDate(expense?.date ? (expense.date.toDate ? expense.date.toDate().toISOString().substring(0, 10) : expense.date) : new Date().toISOString().substring(0, 10));
            setAmount(expense?.amount || '');
            setCategory(expense?.category || EXPENSE_CATEGORIES[0]);
            setNotes(expense?.notes || '');
            setError('');
        }
    }, [isOpen, expense]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        const parsedAmount = parseFloat(amount);
        if (isNaN(parsedAmount) || parsedAmount <= 0) {
            setError('Please enter a valid amount.');
            return;
        }

        const expenseData = {
            date: new Date(date),
            amount: parsedAmount,
            category,
            notes: notes.trim(),
            updatedAt: serverTimestamp(),
        };

        try {
            if (isEditing) {
                const expenseRef = doc(db, getCollectionPath('expenses', userId), expense.id);
                await updateDoc(expenseRef, expenseData);
            } else {
                await addDoc(collection(db, getCollectionPath('expenses', userId)), {
                    ...expenseData,
                    createdAt: serverTimestamp(),
                });
            }
            onClose();
        } catch (err) {
            console.error("Error saving expense:", err);
            setError('Failed to save expense. Check console for details.');
        }
    };

    const handleDelete = async () => {
        if (window.confirm(`Are you sure you want to delete this expense of $${expense.amount}?`)) {
            try {
                const expenseRef = doc(db, getCollectionPath('expenses', userId), expense.id);
                await deleteDoc(expenseRef);
                onClose();
            } catch (err) {
                console.error("Error deleting expense:", err);
                setError('Failed to delete expense.');
            }
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900 bg-opacity-75 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6">
                <div className="flex justify-between items-start border-b pb-3 mb-4">
                    <h2 className="text-2xl font-bold text-indigo-700">{isEditing ? 'Edit Expense' : 'Log New Expense'}</h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-800 transition"><X size={24} /></button>
                </div>

                {error && <div className="bg-red-100 text-red-700 p-3 rounded-lg mb-4">{error}</div>}

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Date</label>
                        <input
                            type="date"
                            value={date}
                            onChange={(e) => setDate(e.target.value)}
                            className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500"
                            required
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Amount ($)</label>
                        <input
                            type="number"
                            step="0.01"
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                            className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500"
                            required
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Category</label>
                        <select
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                            className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500"
                        >
                            {EXPENSE_CATEGORIES.map(c => (
                                <option key={c} value={c}>{c}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Notes/Description</label>
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            rows="2"
                            className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500"
                        />
                    </div>

                    <div className="flex justify-between pt-4">
                        {isEditing && (
                            <button
                                type="button"
                                onClick={handleDelete}
                                className="flex items-center bg-red-500 text-white py-2 px-4 rounded-lg shadow hover:bg-red-600 transition text-sm"
                            >
                                <Trash2 size={16} className="mr-1" /> Delete
                            </button>
                        )}
                        <button
                            type="submit"
                            className="bg-indigo-600 text-white py-2 px-6 rounded-lg shadow-lg hover:bg-indigo-700 transition font-semibold"
                        >
                            {isEditing ? 'Save Changes' : 'Log Expense'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

const ExpenseTracker = ({ expenses, onEdit, db, userId }) => {
    const totalExpenses = expenses.reduce((sum, exp) => sum + exp.amount, 0);

    return (
        <div className="space-y-4">
            <div className="p-4 bg-indigo-600 rounded-xl shadow-lg text-white flex justify-between items-center">
                <h3 className="text-lg font-semibold">Total Tracked Expenses:</h3>
                <span className="text-3xl font-extrabold">${totalExpenses.toFixed(2)}</span>
            </div>

            <div className="overflow-x-auto shadow-md rounded-xl">
                <table className="min-w-full divide-y divide-gray-200 bg-white">
                    <thead className="bg-gray-100">
                        <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Date</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Category</th>
                            <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">Amount</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider hidden md:table-cell">Notes</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                        {expenses.sort((a, b) => b.date.toDate() - a.date.toDate()).map(expense => (
                            <tr key={expense.id} className="hover:bg-gray-50 transition duration-150">
                                <td className="p-4 text-sm font-medium text-gray-900">{formatDate(expense.date)}</td>
                                <td className="p-4 text-sm text-indigo-600 font-medium">{expense.category}</td>
                                <td className="p-4 text-sm text-gray-900 font-bold text-right">${expense.amount.toFixed(2)}</td>
                                <td className="p-4 text-sm text-gray-600 hidden md:table-cell truncate max-w-xs">{expense.notes || '-'}</td>
                                <td className="p-4 text-sm">
                                    <button
                                        onClick={() => onEdit(expense)}
                                        className="text-indigo-600 hover:text-indigo-900 transition p-1 rounded-full hover:bg-indigo-50"
                                        title="Edit Expense"
                                    >
                                        <Edit2 size={16} />
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

// 4. CRM Contact Tracker

const CRMModal = ({ contact, isOpen, onClose, db, userId }) => {
    const isEditing = !!contact;
    const [name, setName] = useState(contact?.name || '');
    const [company, setCompany] = useState(contact?.company || '');
    const [status, setStatus] = useState(contact?.status || CRM_STATUSES[0]);
    const [email, setEmail] = useState(contact?.email || '');
    const [lastInteraction, setLastInteraction] = useState(
        contact?.lastInteraction ? (contact.lastInteraction.toDate ? contact.lastInteraction.toDate().toISOString().substring(0, 10) : contact.lastInteraction) : new Date().toISOString().substring(0, 10)
    );
    const [notes, setNotes] = useState(contact?.notes || '');
    const [error, setError] = useState('');

    useEffect(() => {
        if (isOpen) {
            setName(contact?.name || '');
            setCompany(contact?.company || '');
            setStatus(contact?.status || CRM_STATUSES[0]);
            setEmail(contact?.email || '');
            setLastInteraction(contact?.lastInteraction ? (contact.lastInteraction.toDate ? contact.lastInteraction.toDate().toISOString().substring(0, 10) : contact.lastInteraction) : new Date().toISOString().substring(0, 10));
            setNotes(contact?.notes || '');
            setError('');
        }
    }, [isOpen, contact]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!name.trim() || !company.trim()) {
            setError('Contact Name and Company are required.');
            return;
        }

        const contactData = {
            name: name.trim(),
            company: company.trim(),
            status,
            email: email.trim(),
            lastInteraction: new Date(lastInteraction),
            notes: notes.trim(),
            updatedAt: serverTimestamp(),
        };

        try {
            if (isEditing) {
                const contactRef = doc(db, getCollectionPath('crm', userId), contact.id);
                await updateDoc(contactRef, contactData);
            } else {
                await addDoc(collection(db, getCollectionPath('crm', userId)), {
                    ...contactData,
                    createdAt: serverTimestamp(),
                });
            }
            onClose();
        } catch (err) {
            console.error("Error saving contact:", err);
            setError('Failed to save contact. Check console for details.');
        }
    };

    const handleDelete = async () => {
        if (window.confirm(`Are you sure you want to delete contact: "${contact.name}"?`)) {
            try {
                const contactRef = doc(db, getCollectionPath('crm', userId), contact.id);
                await deleteDoc(contactRef);
                onClose();
            } catch (err) {
                console.error("Error deleting contact:", err);
                setError('Failed to delete contact.');
            }
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900 bg-opacity-75 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6">
                <div className="flex justify-between items-start border-b pb-3 mb-4">
                    <h2 className="text-2xl font-bold text-indigo-700">{isEditing ? 'Edit Contact' : 'Add New Contact'}</h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-800 transition"><X size={24} /></button>
                </div>

                {error && <div className="bg-red-100 text-red-700 p-3 rounded-lg mb-4">{error}</div>}

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700">Name</label>
                            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500" required />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700">Company</label>
                            <input type="text" value={company} onChange={(e) => setCompany(e.target.value)} className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500" required />
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Email</label>
                        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500" />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700">Status</label>
                            <select value={status} onChange={(e) => setStatus(e.target.value)} className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500">
                                {CRM_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700">Last Interaction</label>
                            <input type="date" value={lastInteraction} onChange={(e) => setLastInteraction(e.target.value)} className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500" />
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Notes</label>
                        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows="2" className="mt-1 block w-full border border-gray-300 rounded-lg shadow-sm p-2 focus:ring-indigo-500 focus:border-indigo-500" />
                    </div>

                    <div className="flex justify-between pt-4">
                        {isEditing && (
                            <button
                                type="button"
                                onClick={handleDelete}
                                className="flex items-center bg-red-500 text-white py-2 px-4 rounded-lg shadow hover:bg-red-600 transition text-sm"
                            >
                                <Trash2 size={16} className="mr-1" /> Delete
                            </button>
                        )}
                        <button
                            type="submit"
                            className="bg-indigo-600 text-white py-2 px-6 rounded-lg shadow-lg hover:bg-indigo-700 transition font-semibold"
                        >
                            {isEditing ? 'Save Changes' : 'Add Contact'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

const CRMTracker = ({ contacts, onEdit, db, userId }) => {
    const statusColor = {
        'Lead': 'bg-blue-100 text-blue-700',
        'Prospect': 'bg-yellow-100 text-yellow-700',
        'Engaged': 'bg-green-100 text-green-700',
        'Active Client': 'bg-indigo-100 text-indigo-700',
        'Lost': 'bg-red-100 text-red-700',
    };

    return (
        <div className="space-y-4">
            <div className="p-4 bg-gray-50 rounded-xl shadow-lg flex justify-between items-center border border-gray-200">
                <h3 className="text-lg font-semibold text-gray-700">Total Contacts:</h3>
                <span className="text-3xl font-extrabold text-indigo-600">{contacts.length}</span>
            </div>

            <div className="overflow-x-auto shadow-md rounded-xl">
                <table className="min-w-full divide-y divide-gray-200 bg-white">
                    <thead className="bg-gray-100">
                        <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Name</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Company</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider hidden sm:table-cell">Last Interaction</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                        {contacts.sort((a, b) => b.lastInteraction.toDate() - a.lastInteraction.toDate()).map(contact => (
                            <tr key={contact.id} className="hover:bg-gray-50 transition duration-150">
                                <td className="p-4 text-sm font-medium text-gray-900">{contact.name}</td>
                                <td className="p-4 text-sm text-gray-600">{contact.company}</td>
                                <td className="p-4 text-sm">
                                    <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${statusColor[contact.status]}`}>
                                        {contact.status}
                                    </span>
                                </td>
                                <td className="p-4 text-sm text-gray-600 hidden sm:table-cell">{formatDate(contact.lastInteraction)}</td>
                                <td className="p-4 text-sm">
                                    <button
                                        onClick={() => onEdit(contact)}
                                        className="text-indigo-600 hover:text-indigo-900 transition p-1 rounded-full hover:bg-indigo-50"
                                        title="Edit Contact"
                                    >
                                        <Edit2 size={16} />
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

// 5. Utility UI Components

const TabButton = ({ icon: Icon, label, isActive, onClick }) => (
    <button
        onClick={onClick}
        className={`flex items-center space-x-2 py-3 px-6 rounded-t-xl transition-all duration-200 ${isActive
                ? 'bg-white shadow-inner text-indigo-700 font-bold border-b-2 border-indigo-700'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
    >
        <Icon size={20} />
        <span className="hidden sm:inline">{label}</span>
    </button>
);

const ViewButton = ({ icon: Icon, label, currentView, targetView, onClick }) => (
    <button
        onClick={() => onClick(targetView)}
        className={`flex items-center space-x-1 py-1 px-3 rounded-lg transition-all text-sm ${currentView === targetView
                ? 'bg-indigo-600 text-white shadow'
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
            }`}
    >
        <Icon size={16} />
        <span>{label}</span>
    </button>
);


// 6. Main Application Component

const App = () => {
    const [activeTab, setActiveTab] = useState('tasks');
    const [authReady, setAuthReady] = useState(false);
    const [userId, setUserId] = useState(null);
    const [loading, setLoading] = useState(true);

    const [tasks, setTasks] = useState([]);
    const [expenses, setExpenses] = useState([]);
    const [contacts, setContacts] = useState([]);

    const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
    const [editingTask, setEditingTask] = useState(null);

    const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
    const [editingExpense, setEditingExpense] = useState(null);

    const [isCRMModalOpen, setIsCRMModalOpen] = useState(false);
    const [editingContact, setEditingContact] = useState(null);

    // ------------------- AUTHENTICATION AND INIT -------------------
    useEffect(() => {
        if (!auth) return;

        const setupAuth = async () => {
            try {
                if (initialAuthToken) {
                    await signInWithCustomToken(auth, initialAuthToken);
                } else {
                    await signInAnonymously(auth);
                }
                console.log("Firebase Auth successful.");
            } catch (error) {
                console.error("Firebase Auth failed:", error);
            }
        };

        const unsubscribe = onAuthStateChanged(auth, (user) => {
            setUserId(user ? user.uid : 'anonymous');
            setAuthReady(true);
            setLoading(false);
        });

        if (!userId) {
            setupAuth();
        }

        return () => unsubscribe();
    }, [auth]);

    // ------------------- FIRESTORE LISTENERS -------------------
    const availableAssignees = useMemo(() => {
        if (!authReady || !userId) return MOCK_ASSIGNABLES;
        const currentUser = MOCK_ASSIGNABLES.find(a => a.id === userId);
        return currentUser ? MOCK_ASSIGNABLES : [...MOCK_ASSIGNABLES, { id: userId, name: `User (${userId.substring(0, 4)}...)` }];
    }, [authReady, userId]);

    const setupListener = useCallback((collectionName, setter) => {
        if (!authReady || !userId) return () => { };

        const path = getCollectionPath(collectionName, userId);
        const q = query(collection(db, path));

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const items = [];
            snapshot.forEach((doc) => {
                items.push({ id: doc.id, ...doc.data() });
            });
            setter(items);
        }, (error) => {
            console.error(`Error listening to ${collectionName}:`, error);
        });

        return unsubscribe;
    }, [authReady, userId, db]);

    useEffect(() => {
        if (authReady && userId && db) {
            const unsubTasks = setupListener('tasks', setTasks);
            const unsubExpenses = setupListener('expenses', setExpenses);
            const unsubContacts = setupListener('crm', setContacts);
            return () => {
                unsubTasks();
                unsubExpenses();
                unsubContacts();
            };
        }
    }, [authReady, userId, setupListener]);


    // ------------------- TASK HANDLERS -------------------
    const openTaskModal = (task = null) => {
        setEditingTask(task);
        setIsTaskModalOpen(true);
    };
    const closeTaskModal = () => {
        setEditingTask(null);
        setIsTaskModalOpen(false);
    };

    // ------------------- EXPENSE HANDLERS -------------------
    const openExpenseModal = (expense = null) => {
        setEditingExpense(expense);
        setIsExpenseModalOpen(true);
    };
    const closeExpenseModal = () => {
        setEditingExpense(null);
        setIsExpenseModalOpen(false);
    };

    // ------------------- CRM HANDLERS -------------------
    const openCRMModal = (contact = null) => {
        setEditingContact(contact);
        setIsCRMModalOpen(true);
    };
    const closeCRMModal = () => {
        setEditingContact(null);
        setIsCRMModalOpen(false);
    };


    if (loading) {
        return (
            <div className="flex justify-center items-center h-screen bg-gray-50">
                <div className="text-xl font-semibold text-indigo-600">Loading Workspace...</div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-50 font-sans p-4 sm:p-6">
            <style>
                {/* Apply Inter font and basic styling */}
                {`
                    body { font-family: 'Inter', sans-serif; }
                `}
            </style>
            <header className="mb-6">
                <h1 className="text-3xl font-extrabold text-gray-900 flex items-center">
                    <Settings size={30} className="text-indigo-600 mr-3" />
                    Team Workspace
                </h1>
                <p className="text-sm text-gray-500 mt-1">
                    Your unified tool for Project Management, CRM, and Expense Tracking.
                    <span className="ml-4 font-mono text-xs text-gray-400">User ID: {userId}</span>
                </p>
            </header>

            {/* Tab Navigation */}
            <div className="border-b border-gray-200 flex space-x-2">
                <TabButton icon={Calendar} label="Tasks & Projects" isActive={activeTab === 'tasks'} onClick={() => setActiveTab('tasks')} />
                <TabButton icon={DollarSign} label="Expenses" isActive={activeTab === 'expenses'} onClick={() => setActiveTab('expenses')} />
                <TabButton icon={Users} label="CRM Contacts" isActive={activeTab === 'crm'} onClick={() => setActiveTab('crm')} />
            </div>

            <main className="pt-6">
                {/* Add Item Button */}
                <div className="flex justify-end mb-4">
                    {activeTab === 'tasks' && (
                        <button
                            onClick={() => openTaskModal()}
                            className="flex items-center bg-indigo-600 text-white py-2 px-4 rounded-lg shadow-lg hover:bg-indigo-700 transition font-semibold"
                        >
                            <Plus size={20} className="mr-2" /> New Task
                        </button>
                    )}
                    {activeTab === 'expenses' && (
                        <button
                            onClick={() => openExpenseModal()}
                            className="flex items-center bg-indigo-600 text-white py-2 px-4 rounded-lg shadow-lg hover:bg-indigo-700 transition font-semibold"
                        >
                            <Plus size={20} className="mr-2" /> Log Expense
                        </button>
                    )}
                    {activeTab === 'crm' && (
                        <button
                            onClick={() => openCRMModal()}
                            className="flex items-center bg-indigo-600 text-white py-2 px-4 rounded-lg shadow-lg hover:bg-indigo-700 transition font-semibold"
                        >
                            <Plus size={20} className="mr-2" /> New Contact
                        </button>
                    )}
                </div>

                {/* Tab Content */}
                <div className="bg-white p-4 sm:p-6 rounded-xl shadow-2xl min-h-[60vh] border border-gray-100">
                    {activeTab === 'tasks' && (
                        <TaskManagement tasks={tasks} onEdit={openTaskModal} db={db} userId={userId} />
                    )}
                    {activeTab === 'expenses' && (
                        <ExpenseTracker expenses={expenses} onEdit={openExpenseModal} db={db} userId={userId} />
                    )}
                    {activeTab === 'crm' && (
                        <CRMTracker contacts={contacts} onEdit={openCRMModal} db={db} userId={userId} />
                    )}
                </div>
            </main>

            {/* Modals */}
            <TaskModal
                task={editingTask}
                isOpen={isTaskModalOpen}
                onClose={closeTaskModal}
                db={db}
                userId={userId}
                availableAssignees={availableAssignees}
                allTasks={tasks}
            />

            <ExpenseModal
                expense={editingExpense}
                isOpen={isExpenseModalOpen}
                onClose={closeExpenseModal}
                db={db}
                userId={userId}
            />

            <CRMModal
                contact={editingContact}
                isOpen={isCRMModalOpen}
                onClose={closeCRMModal}
                db={db}
                userId={userId}
            />

        </div>
    );
};

export default App;